import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { request as httpsRequest } from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { processGroupActive } from '../process-group.mjs';
import { notesProjectRoot, snapshotNotesAssets } from './notes-assets.mjs';
import { createNotesNetworkProxy } from './notes-network-proxy.mjs';

const active = new Set();
let closingForSignal = false;
const signalHandlers = new Map();
function installSignals() {
  if (signalHandlers.size) return;
  for (const [signal, code] of [
    ['SIGINT', 130],
    ['SIGTERM', 143],
  ]) {
    const handler = () => {
      if (closingForSignal) return;
      closingForSignal = true;
      void Promise.allSettled(
        [...active].map((harness) => harness.close())
      ).finally(() => process.exit(code));
    };
    signalHandlers.set(signal, handler);
    process.on(signal, handler);
  }
}
function removeSignals() {
  if (active.size || closingForSignal) return;
  for (const [signal, handler] of signalHandlers) process.off(signal, handler);
  signalHandlers.clear();
}

export async function until(
  read,
  predicate,
  { timeoutMs = 20000, label = 'Expected state' } = {}
) {
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (await predicate(value)) return value;
    if (performance.now() >= deadline)
      throw new Error(`${label} was not observed`);
    await delay(50);
  }
}
const stopped = (child) => child.exitCode !== null || child.signalCode !== null;
const groupAlive = (child) => processGroupActive(child.pid);
async function stopGroup(child) {
  if (!child?.pid) return;
  const kill = (signal) => {
    try {
      process.kill(-child.pid, signal);
    } catch (error) {
      // macOS answers EPERM for a group of only zombies; the groupAlive check below still catches a live group.
      if (error.code !== 'ESRCH' && error.code !== 'EPERM') throw error;
    }
  };
  kill('SIGTERM');
  const deadline = performance.now() + 4000;
  while (!stopped(child) && performance.now() < deadline) await delay(50);
  if (await groupAlive(child)) kill('SIGKILL');
  await until(
    () => groupAlive(child),
    (value) => !value,
    { timeoutMs: 4000, label: 'Server process group cleanup' }
  );
}

/** Every root, server group and browser is owned by this fixture, including on failure/signals. */
export async function createNotesHarness({
  prefix = 'notes-harness-',
  layout = 'workspace-title',
  assetsSource,
  serverEnv = {},
  startupTimeoutMs = 25000,
  tls,
  // An existing root the caller has already seeded; it still gets removed on close.
  root: seededRoot,
} = {}) {
  const ca = tls ? await readFile(tls.cert) : undefined;
  const root = await realpath(
    seededRoot ?? (await mkdtemp(path.join(os.tmpdir(), prefix)))
  );
  const browsers = new Set();
  const proxies = new Set();
  let server;
  let origin;
  let logs = '';
  let closed;
  let disposing = false;
  let snapshotting;
  let startServer;
  let restarting;
  const requestApi = async (route, body, timeoutMs = 30000) => {
    const url = `${origin}/api/workspace/${route}`;
    if (!tls)
      return fetch(url, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    return new Promise((resolve, reject) => {
      const request = httpsRequest(
        url,
        {
          ca,
          method: body === undefined ? 'GET' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
        },
        (response) => {
          const chunks = [];
          response.on('data', (chunk) => chunks.push(chunk));
          response.on('error', reject);
          response.on('end', () =>
            resolve({
              ok: response.statusCode >= 200 && response.statusCode < 300,
              status: response.statusCode,
              json: async () => JSON.parse(Buffer.concat(chunks).toString()),
            })
          );
        }
      );
      request.on('error', reject);
      request.end(body === undefined ? undefined : JSON.stringify(body));
    });
  };
  const harness = {
    root,
    pages: path.join(root, 'pages'),
    assets: path.join(root, 'assets'),
    assetsHash: '',
    get origin() {
      return origin;
    },
    get serverPid() {
      return server?.pid;
    },
    get logs() {
      return logs;
    },
    async restart() {
      if (disposing || !origin || restarting)
        throw new Error('Fixture is not running or is restarting');
      const port = new URL(origin).port;
      restarting = (async () => {
        await stopGroup(server);
        if (disposing) throw new Error('Fixture closed during restart');
        origin = undefined;
        logs = '';
        await startServer(port);
      })();
      try {
        await restarting;
      } finally {
        restarting = undefined;
      }
    },
    async api(route, body) {
      const response = await requestApi(route, body);
      const result = await response.json();
      assert(
        response.ok,
        `Fixture API ${response.status}: ${JSON.stringify(result)}`
      );
      return result;
    },
    async saved(id, predicate, options) {
      return until(
        async () =>
          (await harness.api(`page?id=${encodeURIComponent(id)}`)).post,
        predicate,
        { ...options, label: 'Saved fixture revision' }
      );
    },
    async launch(engine, options) {
      const browser = await engine.launch(options);
      browsers.add(browser);
      return browser;
    },
    async networkProxy() {
      const proxy = await createNotesNetworkProxy(origin, {
        ui: harness.assets,
      });
      proxies.add(proxy);
      return proxy;
    },
    ownBrowser(browser) {
      browsers.add(browser);
      return browser;
    },
    close() {
      disposing = true;
      closed ??= (async () => {
        await restarting?.catch(() => {});
        await snapshotting?.catch(() => {});
        const results = await Promise.allSettled(
          [...browsers].map((browser) => browser.close())
        );
        results.push(
          ...(await Promise.allSettled(
            [...proxies].map((proxy) => proxy.close())
          ))
        );
        let failure = results.find(
          (result) => result.status === 'rejected'
        )?.reason;
        let serverStopped = true;
        try {
          await stopGroup(server);
        } catch (error) {
          serverStopped = false;
          failure ??= error;
        }
        try {
          // A browser-close error must not skip server and fixture cleanup.
          if (serverStopped) await rm(root, { recursive: true, force: true });
        } catch (error) {
          failure ??= error;
        } finally {
          active.delete(harness);
          removeSignals();
        }
        if (failure) throw failure;
      })();
      return closed;
    },
  };
  active.add(harness);
  installSignals();
  try {
    await mkdir(harness.pages, { recursive: Boolean(seededRoot) });
    if (layout !== 'legacy' && !seededRoot)
      await writeFile(
        path.join(harness.pages, '.layout.json'),
        JSON.stringify({ version: 1, layout })
      );
    if (disposing) throw new Error('Fixture was closed during initialization');
    snapshotting = snapshotNotesAssets(harness.assets, {
      ...(assetsSource ? { source: assetsSource } : {}),
    });
    harness.assetsHash = await snapshotting;
    if (disposing) throw new Error('Fixture was closed during initialization');
    startServer = async (port = '0') => {
      const env = {
        ...process.env,
        ...serverEnv,
        WORKSPACE_DIR: root,
        PUBLICATION_DIR: path.join(root, 'publications'),
        NOTES_ASSET_DIR: harness.assets,
        NOTES_HOST: '127.0.0.1',
        NOTES_PORT: port,
        NOTES_FINANCE_AUTOSYNC: '0',
      };
      for (const key of [
        'NOTES_TLS_CERT',
        'NOTES_TLS_KEY',
        'NOTES_HTTP_PORT',
        'NOTES_HTTPS_ORIGIN',
        'NOTES_ALLOW_FROM',
      ])
        delete env[key];
      if (tls) {
        env.NOTES_TLS_CERT = tls.cert;
        env.NOTES_TLS_KEY = tls.key;
      }
      server = spawn(
        'rtk',
        [
          'proxy',
          process.execPath,
          '--import',
          'tsx',
          'scripts/notes-server.ts',
        ],
        { cwd: notesProjectRoot, env, stdio: 'pipe', detached: true }
      );
      let spawnError;
      server.on('error', (error) => {
        spawnError = error;
      });
      const capture = (chunk) => {
        logs = `${logs}${chunk}`.slice(-65536);
        origin ??= /Notes server: (https?:\/\/127\.0\.0\.1:\d+)/.exec(
          logs
        )?.[1];
      };
      server.stdout.on('data', capture);
      server.stderr.on('data', capture);
      await until(
        async () => {
          if (spawnError) throw spawnError;
          if (stopped(server))
            throw new Error(`Fixture server stopped: ${logs}`);
          if (!origin) return false;
          try {
            return (await requestApi('pages', undefined, 1000)).ok;
          } catch {
            return false;
          }
        },
        Boolean,
        { timeoutMs: startupTimeoutMs, label: 'Fixture server startup' }
      );
    };
    await startServer();
    return harness;
  } catch (error) {
    await harness.close();
    throw error;
  }
}

export async function withNotesHarness(options, run) {
  const harness = await createNotesHarness(options);
  try {
    return await run(harness);
  } finally {
    await harness.close();
  }
}
// Phones hide the status once saved (cms-ios.css), so wait for the state, not visibility.
export const waitSaved = (page) =>
  page
    .locator('.cms-save-status[data-state="saved"]')
    .waitFor({ state: 'attached' });
export async function endOfParagraph(page, fragment) {
  await page
    .locator('[data-slate-string]')
    .filter({ hasText: fragment })
    .first()
    .click();
  await page.evaluate((fragment) => {
    const leaf = [...document.querySelectorAll('[data-slate-string]')].find(
      (item) => item.textContent.includes(fragment)
    );
    const range = document.createRange();
    range.selectNodeContents(leaf);
    range.collapse(false);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }, fragment);
  // Slate observes DOM selection asynchronously; settle before freezing a test clock.
  await delay(150);
}
export async function openSlash(page) {
  await page.keyboard.type('/');
  await page.locator('.cms-slash-menu').first().waitFor();
}
