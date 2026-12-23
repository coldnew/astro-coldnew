import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium, devices, firefox, webkit } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import {
  createNotesHarness,
  endOfParagraph,
  until,
  waitSaved,
} from '../lib/notes-harness.mjs';
import {
  sampleMetrics,
  serverDurations,
  summarizeSamples,
} from '../lib/sync-baseline.mjs';

const requested = process.argv.find((arg) => arg.startsWith('--samples='));
const count = requested ? Number(requested.slice(10)) : 10;
assert(
  Number.isInteger(count) && count >= 1 && count <= 50,
  '--samples must be 1..50'
);
const output = process.argv
  .find((arg) => arg.startsWith('--output='))
  ?.slice(9);
const selected = process.argv
  .find((arg) => arg.startsWith('--case='))
  ?.slice(7);
const cases = [
  { id: 'small-two-clients', paragraphs: 10, engines: [chromium, firefox] },
  { id: 'medium-two-clients', paragraphs: 500, engines: [chromium, firefox] },
  {
    id: 'large-three-clients',
    paragraphs: 1500,
    engines: [chromium, firefox, chromium],
  },
  {
    id: 'limited-network-three-clients',
    paragraphs: 500,
    engines: [chromium, chromium, chromium],
    limited: true,
  },
  {
    id: 'disconnected-reader',
    paragraphs: 500,
    engines: [chromium, firefox],
    reconnect: true,
  },
  {
    id: 'synthetic-hidden-reader',
    paragraphs: 500,
    engines: [chromium, chromium],
    hidden: true,
  },
  {
    id: 'ipad-webkit-reader',
    paragraphs: 500,
    engines: [chromium, webkit],
    ipad: true,
  },
].filter((item) => !selected || item.id === selected);
assert(cases.length, 'Unknown --case');
const harness = await createNotesHarness({ prefix: 'notes-sync-baseline-' });
const report = {
  version: 1,
  date: new Date().toISOString(),
  node: process.version,
  assetManifestHash: harness.assetsHash,
  clocks:
    'Each browser interval uses its own performance.now. Cross-client interval uses notices received by one Node controller; includes bridge delay.',
  limitations: [
    'Loopback plus CDP network emulation, not a physical LAN measurement.',
    'Frame opportunity is two rAF callbacks, not proof of hardware paint.',
    'Hidden case overrides document visibility for app lifecycle only; native background scheduler is not emulated.',
    'iPad uses Playwright WebKit device emulation; no physical iPad/IME claim.',
    'Payload bytes exclude HTTP/TLS framing, presence, heartbeat and initial assets.',
    'Server phases can overlap (e.g. checkpoint can wait for source lock); do not add them as independent costs.',
    'p95 is a nearest-rank estimate; use more samples before setting budgets.',
  ],
  cases: [],
};
let sampleNumber = 0;
try {
  for (const fixture of cases) {
    const markdown = `Editable slot.\n\n${Array.from({ length: fixture.paragraphs - 1 }, (_, i) => `Paragraph ${i}: ${'Unchanged sentence. '.repeat(8)}\n\n`).join('')}`;
    const { post } = await harness.api('page', {
      frontmatter: {
        title: 'Synthetic synchronization fixture',
        workspaceId: 'personal',
      },
      markdown,
    });
    const browsers = [],
      clients = [],
      notices = new Map(),
      responses = [],
      requests = new Map(),
      reads = [];
    const pendingBodies = new Set();
    const activeReads = new Set();
    const settleReads = () =>
      until(
        () => activeReads.size + pendingBodies.size,
        (size) => size === 0,
        { timeoutMs: 30000, label: 'Benchmark response bodies' }
      );
    const errors = [];
    const addBody = (promise) => {
      pendingBodies.add(promise);
      void promise.finally(() => pendingBodies.delete(promise));
    };
    try {
      for (let index = 0; index < fixture.engines.length; index++) {
        const engine = fixture.engines[index];
        const browser = withoutServiceWorker(await harness.launch(engine));
        browsers.push(browser);
        const context = await browser.newContext(
          fixture.ipad && index === 1
            ? devices['iPad Pro 11']
            : { viewport: { width: 1280, height: 900 } }
        );
        const page = await context.newPage();
        page.setDefaultTimeout(30000);
        page.on('pageerror', (error) => errors.push(error.message));
        await page.exposeBinding('__notesBenchmarkNotice', (_source, event) => {
          const sample = notices.get(event.sample);
          if (sample && ['input', 'dom', 'frame'].includes(event.phase))
            sample[index][event.phase] = performance.now();
        });
        await page.addInitScript(() => {
          sessionStorage.setItem('notes:sync-timing', '1');
          window.__syncProbe = undefined;
          document.addEventListener(
            'beforeinput',
            () => {
              const probe = window.__syncProbe;
              if (probe?.writer) {
                probe.nativeInputAt = performance.now();
                void window.__notesBenchmarkNotice({
                  sample: probe.sample,
                  phase: 'input',
                });
              }
            },
            true
          );
          new MutationObserver(() => {
            const probe = window.__syncProbe;
            if (
              !probe ||
              probe.domAt !== undefined ||
              !document
                .querySelector('[data-slate-string]')
                ?.textContent.includes(probe.token)
            )
              return;
            probe.domAt = performance.now();
            void window.__notesBenchmarkNotice({
              sample: probe.sample,
              phase: 'dom',
            });
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                if (window.__syncProbe !== probe) return;
                probe.frameAt = performance.now();
                void window.__notesBenchmarkNotice({
                  sample: probe.sample,
                  phase: 'frame',
                });
              })
            );
          }).observe(document, {
            subtree: true,
            childList: true,
            characterData: true,
          });
        });
        page.on('request', (request) => {
          if (
            ['/api/workspace/page', '/api/workspace/pages'].includes(
              new URL(request.url()).pathname
            )
          )
            activeReads.add(request);
          if (
            request.method() === 'POST' &&
            new URL(request.url()).pathname === '/api/workspace/save'
          ) {
            const body = request.postDataJSON();
            requests.set(
              body.requestId,
              Buffer.byteLength(request.postData() ?? '')
            );
          }
        });
        page.on('requestfinished', (request) => activeReads.delete(request));
        page.on('requestfailed', (request) => activeReads.delete(request));
        page.on('response', (response) => {
          const pathname = new URL(response.url()).pathname;
          if (pathname === '/api/workspace/save')
            addBody(
              (async () => {
                const body = await response.body();
                const result = JSON.parse(body.toString());
                responses.push({
                  requestId: result.requestId,
                  revision: result.post?.revision,
                  status: response.status(),
                  bytes: body.length,
                  server: serverDurations(response.headers()['server-timing']),
                });
              })().catch((error) => {
                errors.push(error.message);
              })
            );
          else if (
            ['/api/workspace/page', '/api/workspace/pages'].includes(pathname)
          )
            addBody(
              response
                .body()
                .then((body) => {
                  reads.push(body.length);
                })
                .catch(() => {})
            );
        });
        const faultProxy =
          fixture.reconnect && index === 1
            ? await harness.networkProxy()
            : undefined;
        await page.goto(
          `${faultProxy?.origin ?? harness.origin}/app?workspace=personal&path=${encodeURIComponent(post.path)}`
        );
        await page
          .locator('[data-slate-string]')
          .filter({ hasText: 'Editable slot.' })
          .first()
          .waitFor();
        await waitSaved(page);
        if (fixture.limited) {
          const session = await context.newCDPSession(page);
          await session.send('Network.enable');
          await session.send('Network.emulateNetworkConditions', {
            offline: false,
            latency: 120,
            downloadThroughput: 256000,
            uploadThroughput: 128000,
            connectionType: 'cellular3g',
          });
        }
        if (fixture.hidden && index > 0)
          await page.evaluate(() => {
            Object.defineProperty(document, 'visibilityState', {
              configurable: true,
              get: () => 'hidden',
            });
            Object.defineProperty(document, 'hidden', {
              configurable: true,
              get: () => true,
            });
            document.dispatchEvent(new Event('visibilitychange'));
          });
        clients.push({
          page,
          context,
          faultProxy,
          engine: engine.name(),
          version: browser.version(),
        });
      }
      for (const { page } of clients)
        await page.locator('.cms-page-presence').waitFor();
      await settleReads();
      const samples = [];
      for (let index = 0; index < count; index++) {
        const sample = ++sampleNumber;
        const token = ` sync_sample_${sample}.`;
        notices.set(
          sample,
          clients.map(() => ({}))
        );
        const readStart = reads.length;
        const responseStart = responses.length;
        for (let client = 0; client < clients.length; client++)
          await clients[client].page.evaluate(
            ({ token, sample, writer }) => {
              window.__notesSyncTiming = [];
              window.__syncProbe = { token, sample, writer };
            },
            { token, sample, writer: client === 0 }
          );
        await endOfParagraph(clients[0].page, 'Editable slot.');
        if (fixture.reconnect) {
          clients[1].faultProxy.setOnline(false);
          await clients[1].context.setOffline(true);
        }
        await clients[0].page.keyboard.insertText(token);
        await until(
          () =>
            responses
              .slice(responseStart)
              .find((response) => response.status === 200),
          Boolean,
          { timeoutMs: 30000, label: 'Confirmed benchmark save' }
        );
        const response = responses
          .slice(responseStart)
          .find((response) => response.status === 200);
        if (fixture.reconnect) {
          await new Promise((resolve) => setTimeout(resolve, 1500));
          assert.equal(
            await clients[1].page.evaluate(() => window.__syncProbe.domAt),
            undefined,
            'Disconnected reader unexpectedly received content'
          );
          clients[1].faultProxy.setOnline(true);
          await clients[1].context.setOffline(false);
        }
        for (const { page } of clients)
          await page.waitForFunction(
            () => window.__syncProbe?.domAt !== undefined
          );
        for (const { page } of clients)
          await page
            .waitForFunction(
              () => window.__syncProbe?.frameAt !== undefined,
              undefined,
              { timeout: 3000 }
            )
            .catch(() => {});
        await settleReads();
        const snapshots = await Promise.all(
          clients.map(({ page }) =>
            page.evaluate(() => ({
              trace: window.__notesSyncTiming ?? [],
              nativeInputAt: window.__syncProbe.nativeInputAt,
              domAt: window.__syncProbe.domAt,
              frameAt: window.__syncProbe.frameAt ?? null,
              visibility: document.visibilityState,
            }))
          )
        );
        await until(
          () => notices.get(sample),
          (current) =>
            Number.isFinite(current[0]?.input) &&
            current.slice(1).every((reader) => Number.isFinite(reader.dom)),
          { label: 'Controller observation notices' }
        );
        assert(
          Number.isFinite(snapshots[0].nativeInputAt),
          'Native input event was not observed'
        );
        const metric = sampleMetrics({
          writer: snapshots[0].trace,
          writerInputAt: snapshots[0].nativeInputAt,
          readers: snapshots.slice(1).map((snapshot) => ({
            ...snapshot,
            visibilityModel: fixture.hidden
              ? 'synthetic-document-property'
              : 'native-automation',
          })),
          requestId: response.requestId,
          revision: response.revision,
          controller: notices.get(sample),
          bytes: {
            saveRequest: requests.get(response.requestId),
            saveResponse: response.bytes,
            readResponses: reads
              .slice(readStart)
              .reduce((sum, value) => sum + value, 0),
          },
          server: response.server,
        });
        assert(
          metric.writer.inputToConfirmedMs !== null,
          'Missing writer clock correlation'
        );
        for (const reader of metric.readers)
          assert(
            reader.controllerInputToDomMs !== null,
            'Missing receiver observation'
          );
        samples.push(metric);
        for (const { page } of clients) await waitSaved(page);
      }
      assert.deepEqual(errors, []);
      report.cases.push({
        id: fixture.id,
        paragraphs: fixture.paragraphs,
        sourceBytes: Buffer.byteLength(markdown),
        connections: clients.length,
        clients: clients.map(({ engine, version }) => ({ engine, version })),
        network: fixture.limited
          ? {
              model: 'CDP',
              latencyMs: 120,
              downloadBytesPerSecond: 256000,
              uploadBytesPerSecond: 128000,
            }
          : { model: 'loopback' },
        lifecycle: fixture.reconnect
          ? {
              offlineReaderMs: 1500,
              recovery:
                'actual proxy socket reset, then SSE reconnect and authoritative reread',
            }
          : fixture.hidden
            ? { model: 'synthetic hidden; native scheduler not emulated' }
            : { model: 'native automation visibility' },
        summary: summarizeSamples(samples),
        samples,
      });
      console.error(
        `${fixture.id}: ${samples.length} correlated saves completed`
      );
    } finally {
      await Promise.allSettled(browsers.map((browser) => browser.close()));
    }
  }
  const json = `${JSON.stringify(report, null, 2)}\n`;
  if (output) await writeFile(output, json);
  else process.stdout.write(json);
} finally {
  await harness.close();
}
