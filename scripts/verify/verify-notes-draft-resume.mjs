import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { createNotesHarness, until, waitSaved } from '../lib/notes-harness.mjs';

const fixture = await createNotesHarness({ prefix: 'notes-draft-resume-' });
const baseText =
  'Local slot.\n\nRemote slot.\n\n<Unknown value={{ keep: "中文🙂" }} />\n';
const localText = baseText.replace('Local slot.', 'Local continued.');
const remoteText = baseText.replace('Remote slot.', 'Remote continued.');
const mergedText = localText.replace('Remote slot.', 'Remote continued.');
const records = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('notes-drafts', 1);
        request.onsuccess = () => {
          const db = request.result;
          const transaction = db.transaction('drafts', 'readonly');
          const all = transaction.objectStore('drafts').getAll();
          transaction.oncomplete = () => {
            db.close();
            resolve(all.result);
          };
          transaction.onerror = () => {
            db.close();
            reject(transaction.error);
          };
        };
        request.onerror = () => reject(request.error);
      })
  );
async function seed(page, source, patch = {}) {
  return page.evaluate(
    ({ source, patch, localText }) =>
      new Promise((resolve, reject) => {
        const session = sessionStorage.getItem('notes-draft-session');
        const draft = {
          key: `${source.id}|${session}`,
          session,
          page: source.id,
          workspaceId: source.workspaceId,
          path: source.path,
          baseRevision: source.revision,
          base: {
            revision: source.revision,
            markdown: source.markdown,
            frontmatter: source.frontmatter,
          },
          markdown: localText,
          form: {
            title: source.frontmatter.title,
            workspaceId: source.workspaceId,
          },
          version: crypto.randomUUID(),
          updatedAt: new Date().toISOString(),
          ...patch,
        };
        if (patch.session) draft.key = `${source.id}|${patch.session}`;
        const request = indexedDB.open('notes-drafts', 1);
        request.onupgradeneeded = () =>
          request.result.createObjectStore('drafts', { keyPath: 'key' });
        request.onsuccess = () => {
          const db = request.result;
          const transaction = db.transaction('drafts', 'readwrite');
          transaction.objectStore('drafts').put(draft);
          transaction.oncomplete = () => {
            db.close();
            resolve(draft);
          };
          transaction.onerror = () => {
            db.close();
            reject(transaction.error);
          };
        };
        request.onerror = () => reject(request.error);
      }),
    { source, patch, localText }
  );
}

try {
  for (const engine of [chromium, firefox]) {
    const browser = withoutServiceWorker(await fixture.launch(engine));
    const context = await browser.newContext();
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('dialog', (dialog) => void dialog.accept());
    const errors = [];
    const saves = [];
    let sourceReads = 0;
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => {
      const pathname = new URL(request.url()).pathname;
      if (pathname === '/api/workspace/save')
        saves.push(request.postDataJSON());
      if (pathname === '/api/workspace/page' && request.method() === 'GET')
        sourceReads++;
    });
    const create = async () =>
      (
        await fixture.api('page', {
          frontmatter: {
            title: `Resume ${engine.name()} ${randomUUID()}`,
            workspaceId: 'personal',
            custom: { keep: ['中文', '🙂'] },
          },
          markdown: baseText,
        })
      ).post;
    const open = async (source) => {
      await page.goto(
        `${fixture.origin}/app?workspace=personal&path=${encodeURIComponent(source.path)}`
      );
      await page.waitForFunction(
        (title) =>
          document.querySelector('[aria-label="筆記標題"]')?.value === title,
        source.frontmatter.title
      );
      await waitSaved(page);
    };
    const changeRemote = (source, markdown, metadata = {}) =>
      fixture.api('page', {
        path: source.path,
        revision: source.revision,
        markdown,
        frontmatter: metadata,
      });

    // A durable owned snapshot from before send: refresh after another connection edited.
    {
      const source = await create();
      await open(source);
      const own = await seed(page, source);
      await changeRemote(source, remoteText);
      const start = saves.length;
      await page.reload();
      const saved = await fixture.saved(
        source.id,
        (post) => post.markdown === mergedText
      );
      await waitSaved(page);
      assert.deepEqual(saved.frontmatter.custom, source.frontmatter.custom);
      assert.equal(await page.locator('.cms-draft-offer').count(), 0);
      assert(saves.length > start);
      assert.equal(
        await page.evaluate(() =>
          sessionStorage.getItem('notes-draft-session')
        ),
        own.session
      );
      assert.equal(
        (await records(page)).filter((draft) => draft.page === source.id)
          .length,
        0
      );
    }

    for (const kind of [
      'overlap',
      'retained',
      'other-owner',
      'future',
      'locked',
      'storage-failure',
    ]) {
      const source = await create();
      await open(source);
      const patch =
        kind === 'retained'
          ? { retained: true }
          : kind === 'other-owner'
            ? { session: `other-${randomUUID()}` }
            : kind === 'future'
              ? { pendingSave: { version: 99, opaque: 'keep' } }
              : {};
      const original = await seed(page, source, patch);
      await changeRemote(
        source,
        kind === 'overlap'
          ? baseText.replace('Local slot.', 'Overlapping remote.')
          : remoteText,
        kind === 'locked' ? { locked: true } : {}
      );
      if (kind === 'storage-failure') {
        await page.addInitScript(
          ({ id, mergedText }) => {
            const put = IDBObjectStore.prototype.put;
            IDBObjectStore.prototype.put = function (value, ...args) {
              if (
                this.name === 'drafts' &&
                value?.page === id &&
                !value.retained &&
                value.markdown === mergedText
              )
                throw new Error('Deliberate durable continuation failure');
              return put.call(this, value, ...args);
            };
          },
          { id: source.id, mergedText }
        );
      }
      const start = saves.length;
      await page.reload();
      await page.locator('.cms-draft-offer').waitFor();
      await page.waitForTimeout(1200); // Beyond autosave debounce: a blocked draft must send nothing.
      assert.equal(saves.length, start, `${kind}: must not save`);
      assert.deepEqual(
        (await records(page)).find((draft) => draft.key === original.key),
        original
      );
      assert.notEqual(
        (await fixture.api(`page?id=${source.id}`)).post.markdown,
        mergedText
      );
      console.log(`${engine.name()}: ${kind} preserved without a save`);
    }

    // A copied sessionStorage namespace cannot take over a live writer's lease.
    {
      const source = await create();
      await open(source);
      const original = await seed(page, source);
      const sibling = await context.newPage();
      let siblingSaves = 0;
      sibling.on('request', (request) => {
        if (new URL(request.url()).pathname === '/api/workspace/save')
          siblingSaves++;
      });
      await sibling.addInitScript((session) => {
        if (window === window.top)
          sessionStorage.setItem('notes-draft-session', session);
      }, original.session);
      await sibling.goto(
        `${fixture.origin}/app?workspace=personal&path=${encodeURIComponent(source.path)}`
      );
      await sibling.locator('.cms-draft-offer').waitFor();
      assert.notEqual(
        await sibling.evaluate(() =>
          sessionStorage.getItem('notes-draft-session')
        ),
        original.session
      );
      assert.deepEqual(
        (await records(sibling)).find((draft) => draft.key === original.key),
        original
      );
      assert.equal(siblingSaves, 0);
      await sibling.close();
    }

    // Resolve the original UUID first: already committed or definitely rejected.
    for (const committed of [true, false]) {
      const source = await create();
      await open(source);
      const requestId = randomUUID();
      const input = {
        path: source.path,
        revision: source.revision,
        markdown: localText,
        frontmatter: {
          title: source.frontmatter.title,
          workspaceId: 'personal',
        },
      };
      const acknowledgement = committed
        ? await fixture.api('save', { requestId, ...input })
        : await changeRemote(source, remoteText);
      if (committed) await fixture.restart();
      const newerText = localText.replace(
        'Local continued.',
        'Local continued with newer text.'
      );
      await seed(page, source, {
        markdown: newerText,
        pendingSave: {
          version: 2,
          requestId,
          page: source.id,
          documentId: source.id,
          input,
          form: { title: source.frontmatter.title, workspaceId: 'personal' },
        },
      });
      const start = saves.length;
      const reads = sourceReads;
      await page.reload();
      const expected = committed
        ? newerText
        : newerText.replace('Remote slot.', 'Remote continued.');
      await fixture
        .saved(source.id, (post) => post.markdown === expected)
        .catch(async (error) => {
          console.error('Pending replay diagnostics', {
            saves: saves.slice(start),
            screen: (await page.locator('body').innerText()).slice(-5000),
            drafts: await records(page),
            errors,
          });
          throw error;
        });
      await waitSaved(page);
      console.log(
        `${engine.name()}: ${committed ? 'committed receipt' : 'definite revision rejection'} resumes newer input`
      );
      assert.equal(saves[start].requestId, requestId);
      assert.equal(saves[start].markdown, localText);
      assert(
        saves.slice(start + 1).some((save) => save.requestId !== requestId)
      );
      assert(
        sourceReads > reads + 1,
        'Confirmed pending save must reread authoritative source'
      );
      assert.notEqual(
        (await fixture.api(`page?id=${source.id}`)).post.revision,
        acknowledgement.post.revision
      );
    }
    // Real editor draft plus failed transport; another connection changes a
    // different paragraph before online / foreground lifecycle events arrive.
    {
      const stopEvents = (route) => route.abort('internetdisconnected');
      const stopSave = (route) => route.abort('internetdisconnected');
      await page.route('**/api/workspace/events', stopEvents);
      const source = await create();
      await open(source);
      await page.route('**/api/workspace/save', stopSave);
      // The intentionally broken event stream shows the dismissible PWA notice.
      await page
        .getByRole('button', { name: '關閉連線與更新提示', exact: true })
        .click();
      await page
        .getByRole('button', { name: 'MDX 原始碼', exact: true })
        .click();
      await page.getByLabel('MDX 原始碼', { exact: true }).fill(localText);
      const original = await until(
        () => records(page),
        (all) =>
          all.some(
            (draft) => draft.page === source.id && draft.pendingSave?.requestId
          ),
        { label: 'Durable offline editor request' }
      );
      const pending = original.find(
        (draft) => draft.page === source.id
      ).pendingSave;
      await changeRemote(source, remoteText);
      await page.unroute('**/api/workspace/save', stopSave);
      const start = saves.length;
      await page.evaluate(() => {
        window.dispatchEvent(new Event('online'));
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await fixture.saved(source.id, (post) => post.markdown === mergedText);
      await waitSaved(page);
      assert.equal(saves[start].requestId, pending.requestId);
      assert.equal(await page.locator('.cms-draft-offer').count(), 0);
      await page.unroute('**/api/workspace/events', stopEvents);
      console.log(
        `${engine.name()}: offline editor and foreground events resolve original UUID then merge`
      );
    }
    assert.deepEqual(errors, []);
    console.log(
      `${engine.name()}: owned rebase, overlap, retention, ownership, future format, lock, persistence failure and original UUID replay passed`
    );
    await browser.close();
  }
} finally {
  await fixture.close();
}
