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
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';

/** Who is viewing a page: in memory only, never a write to notes. */
const isPresence = (request) =>
  new URL(request.url()).pathname === '/api/workspace/presence';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-conflicts-'))
);
let server, browser;
const terminateServer = async () => {
  if (!server) return;
  const exited =
    server.exitCode === null
      ? new Promise((resolve) => server.once('exit', resolve))
      : Promise.resolve();
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
  await exited;
};
try {
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  await writeFile(
    path.join(pages, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  server = spawn(
    'rtk',
    ['proxy', process.execPath, '--import', 'tsx', 'scripts/notes-server.ts'],
    {
      env: {
        ...process.env,
        WORKSPACE_DIR: root,
        PUBLICATION_DIR: path.join(root, 'publications'),
        NOTES_HOST: '127.0.0.1',
        NOTES_PORT: String(port),
      },
      stdio: 'pipe',
      detached: true,
    }
  );
  let logs = '';
  server.stderr.on('data', (chunk) => {
    logs += chunk;
  });
  for (let attempt = 0; ; attempt++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {}
    if (attempt > 160) throw new Error(logs);
    await delay(100);
  }
  const api = async (route, body, expected = 200) => {
    const response = await fetch(`${origin}/api/workspace/${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    const data = await response.json();
    assert.equal(response.status, expected, JSON.stringify(data));
    return data;
  };

  for (const engine of [chromium, firefox].filter((engine) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox')
      .split(',')
      .includes(engine.name())
  )) {
    const baseBody =
      '# 原始標題\n\n<Unknown value={{ keep: "中文🙂" }} />\n\nBase body.\n';
    const original = (
      await api('page', {
        frontmatter: {
          title: `Conflict ${engine.name()}`,
          workspaceId: 'personal',
          description: 'Original description',
          custom: { keep: ['中文', 'English'] },
          customNull: null,
          customEmpty: '',
          alias: ['/original-public-alias/'],
        },
        preserveEmptyFields: ['customNull', 'customEmpty'],
        markdown: baseBody,
      })
    ).post;
    const other = (
      await api('page', {
        frontmatter: {
          title: `Other ${engine.name()}`,
          workspaceId: 'personal',
        },
        markdown: 'Other document.\n',
      })
    ).post;
    assert.equal(
      (await api(`page?id=${original.id}`)).post.revision,
      original.revision
    );
    browser = await engine.launch();
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    // Playwright's Firefox driver fails (lost page, aborted unroute) once the
    // notes service worker intercepts requests. Nothing here covers the worker
    // (verify-notes-pwa/offline-* do). The dom.serviceWorkers.enabled pref is
    // not usable: it also stops page.route from intercepting.
    if (engine.name() === 'firefox')
      await page.addInitScript(() => {
        delete Navigator.prototype.serviceWorker;
      });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    let acceptDialogs = true;
    let dialogCount = 0;
    page.on('dialog', (dialog) => {
      dialogCount++;
      void (acceptDialogs ? dialog.accept() : dialog.dismiss());
    });
    await page.goto(
      `${origin}/app?workspace=personal&path=${encodeURIComponent(original.path)}`
    );
    await page.getByLabel('筆記標題', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'MDX 原始碼', exact: true }).click();
    const source = page.getByLabel('MDX 原始碼', { exact: true });
    const localBody = `${baseBody}\nLocal words must remain.\n`;
    await source.fill(localBody);
    const remoteBody = `${baseBody}\nRemote words.\n`;
    let remote = (
      await api('page', {
        path: original.path,
        revision: original.revision,
        frontmatter: { description: 'Remote description' },
        markdown: remoteBody,
      })
    ).post;
    await page.locator('.cms-save-status[data-state="conflict"]').waitFor();
    assert.equal(
      await page
        .getByRole('navigation', { name: '文件目錄', exact: true })
        .count(),
      0
    );
    await page.getByRole('button', { name: '文件目錄', exact: true }).click();
    await page
      .getByRole('navigation', { name: '文件目錄', exact: true })
      .waitFor();
    await page.keyboard.press('Escape');
    await page
      .getByRole('navigation', { name: '文件目錄', exact: true })
      .waitFor({ state: 'detached' });
    let writes = 0;
    page.on('request', (request) => {
      if (request.method() === 'POST' && !isPresence(request)) writes++;
    });
    await page.getByRole('button', { name: '比較版本', exact: true }).click();
    const review = page.getByRole('region', { name: '版本比較', exact: true });
    await review
      .getByRole('region', { name: '磁碟版本正文', exact: true })
      .getByText('Remote words.', { exact: false })
      .waitFor();
    assert.equal(
      await review
        .getByRole('region', { name: '原始基準正文', exact: true })
        .textContent(),
      baseBody
    );
    assert.equal(
      await review
        .getByRole('region', { name: '本地內容正文', exact: true })
        .textContent(),
      localBody
    );
    await review
      .getByRole('region', { name: '屬性 description', exact: true })
      .getByText('Remote description', { exact: false })
      .waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1
      ),
      false
    );
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/conflicts-${engine.name()}-mobile.png`,
      fullPage: true,
    });
    assert.equal(
      await review
        .getByRole('region', { name: '本地內容正文', exact: true })
        .getAttribute('tabindex'),
      '0'
    );
    await page.setViewportSize({ width: 1280, height: 900 });

    // A fresh read follows stable identity after a title/path change.
    remote = (
      await api('page', {
        path: remote.path,
        revision: remote.revision,
        frontmatter: { title: `${original.frontmatter.title} renamed` },
        markdown: `${remoteBody}\nSecond remote version.\n`,
      })
    ).post;
    assert.notEqual(remote.path, original.path);
    await review
      .getByRole('button', { name: '重新讀取磁碟版本', exact: true })
      .click();
    await review
      .getByRole('region', { name: '磁碟版本正文', exact: true })
      .getByText('Second remote version.', { exact: false })
      .waitFor();
    assert((await review.textContent()).includes(remote.path));
    assert((await source.textContent()).includes('Local words must remain.'));

    // Duplicate IDs and removed source files produce actionable read errors, never an arbitrary match.
    const rawRemote = await readFile(path.join(pages, remote.path), 'utf8');
    const duplicate = path.join(
      pages,
      'personal',
      `duplicate-${engine.name()}.mdx`
    );
    await writeFile(duplicate, rawRemote);
    const duplicateError = (await api(`page?id=${original.id}`, undefined, 409))
      .error;
    assert.match(duplicateError, /ID|識別碼/);
    await review
      .getByRole('button', { name: '重新讀取磁碟版本', exact: true })
      .click();
    await review
      .getByRole('alert')
      .getByText(duplicateError, { exact: false })
      .waitFor();
    await rm(duplicate);
    await rm(path.join(pages, remote.path));
    await api(`page?id=${original.id}`, undefined, 404);
    await review
      .getByRole('button', { name: '重新讀取磁碟版本', exact: true })
      .click();
    await review
      .getByRole('alert')
      .getByText('找不到這篇筆記', { exact: false })
      .waitFor();
    assert((await source.textContent()).includes('Local words must remain.'));
    await writeFile(path.join(pages, remote.path), rawRemote);

    // A delayed comparison cannot reappear after navigating to another document.
    let release, started;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const reading = new Promise((resolve) => {
      started = resolve;
    });
    await page.route('**/api/workspace/page?id=*', async (route) => {
      const response = await route.fetch();
      started();
      await gate;
      await route.fulfill({ response });
    });
    await review
      .getByRole('button', { name: '重新讀取磁碟版本', exact: true })
      .click();
    await reading;
    await page
      .getByRole('button', { name: other.frontmatter.title, exact: true })
      .click();
    await page.waitForFunction(
      (title) =>
        document.querySelector('[aria-label="筆記標題"]')?.value === title,
      other.frontmatter.title
    );
    release();
    await delay(300);
    assert.equal(await review.count(), 0);
    assert.equal(
      writes,
      0,
      'comparison and navigation must never POST note content'
    );
    assert.equal(
      (await api(`page?id=${original.id}`)).post.revision,
      remote.revision
    );
    assert.deepEqual(
      (await api(`page?id=${original.id}`)).post.frontmatter.custom,
      original.frontmatter.custom
    );

    // A private local copy has a separate immutable receipt, including across reload.
    await page.unroute('**/api/workspace/page?id=*');
    await page.goto(
      `${origin}/app?workspace=personal&path=${encodeURIComponent(remote.path)}`
    );
    await page.getByRole('button', { name: '還原草稿', exact: true }).click();
    await page.locator('.cms-save-status[data-state="conflict"]').waitFor();
    if (!(await source.isVisible()))
      await page
        .getByRole('button', { name: 'MDX 原始碼', exact: true })
        .click();
    await page.getByRole('button', { name: '比較版本', exact: true }).click();
    await review
      .getByRole('region', { name: '磁碟版本正文', exact: true })
      .getByText('Second remote version.', { exact: false })
      .waitFor();
    const copies = [];
    let loseCopyAcknowledgement = true;
    const copySave = async (route) => {
      copies.push(route.request().postDataJSON());
      if (loseCopyAcknowledgement) {
        loseCopyAcknowledgement = false;
        await route.fetch();
        await route.abort('failed');
      } else await route.continue();
    };
    await page.route('**/api/workspace/save', copySave);
    await review
      .getByRole('button', { name: '另存本地內容為私人筆記', exact: true })
      .click();
    await review.getByText('另存尚未完成確認', { exact: false }).waitFor();
    const findCopies = async () =>
      (await api('pages')).posts.filter(
        (post) => post.title === copies[0].frontmatter.title
      );
    const firstCopies = await findCopies();
    assert.equal(firstCopies.length, 1);
    const recovered = (await api(`page?id=${firstCopies[0].id}`)).post;
    assert.equal(recovered.markdown, localBody);
    assert.equal(recovered.frontmatter.published, false);
    assert.equal(recovered.frontmatter.alias, undefined);
    assert.equal(recovered.frontmatter.parentId, undefined);
    assert.equal(recovered.frontmatter.customNull, null);
    assert.equal(recovered.frontmatter.customEmpty, '');
    assert.deepEqual(recovered.frontmatter.custom, original.frontmatter.custom);
    await source.fill(`${localBody}\nNewer words after copy sent.\n`);
    const draftRecords = () =>
      page.evaluate(async () => {
        const db = await new Promise((resolve) => {
          const request = indexedDB.open('notes-drafts', 1);
          request.onsuccess = () => resolve(request.result);
        });
        const drafts = await new Promise((resolve) => {
          const request = db
            .transaction('drafts')
            .objectStore('drafts')
            .getAll();
          request.onsuccess = () => resolve(request.result);
        });
        db.close();
        return drafts;
      });
    for (let attempt = 0; ; attempt++) {
      if (
        (await draftRecords()).some(
          (draft) =>
            draft.recoveryCopy?.pending &&
            draft.markdown.includes('Newer words after copy sent.')
        )
      )
        break;
      if (attempt > 80)
        throw new Error('Newer recovery draft was not persisted');
      await delay(50);
    }
    assert(
      (
        await review
          .getByRole('region', { name: '本地內容正文', exact: true })
          .textContent()
      ).includes('Newer words after copy sent.'),
      'the current review must contain the latest source edit before reload'
    );
    await page.reload();
    // Since 6408b215 a draft carrying an unconfirmed recovery copy is offered
    // for review instead of being restored automatically.
    const copyOffer = page.locator('.cms-draft-offer');
    await copyOffer.getByText('伺服器版本在草稿之後已變更').waitFor();
    assert.equal(
      await page.getByRole('button', { name: '比較版本', exact: true }).count(),
      0,
      'a recovery-copy draft is not applied before it is chosen'
    );
    await copyOffer
      .getByRole('button', { name: '還原草稿', exact: true })
      .click();
    await page.getByRole('button', { name: '比較版本', exact: true }).waitFor();
    await page.getByRole('button', { name: '比較版本', exact: true }).click();
    assert(
      (
        await review
          .getByRole('region', { name: '本地內容正文', exact: true })
          .textContent()
      ).includes('Newer words after copy sent.'),
      'newer text must already be restored before retrying the copy'
    );
    await review
      .getByRole('button', { name: '重試另存私人筆記', exact: true })
      .click();
    await review
      .getByRole('button', { name: '開啟私人復原筆記', exact: true })
      .waitFor();
    assert.equal(copies.length, 2);
    assert.deepEqual(copies[1], copies[0]);
    assert.equal((await findCopies()).length, 1);
    assert(
      (
        await review
          .getByRole('region', { name: '本地內容正文', exact: true })
          .textContent()
      ).includes('Newer words after copy sent.')
    );
    assert.equal(
      (await api(`page?id=${original.id}`)).post.revision,
      remote.revision
    );
    assert.equal(
      (await api(`page?id=${recovered.id}`)).post.markdown,
      localBody
    );
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1
      ),
      false
    );
    await review
      .getByRole('button', { name: '開啟私人復原筆記', exact: true })
      .click();
    await page.waitForFunction(
      (title) =>
        document.querySelector('[aria-label="筆記標題"]')?.value === title,
      recovered.frontmatter.title
    );
    await page.unroute('**/api/workspace/save', copySave);

    // Adopt disk without replaying the failed original request, keeping an independent backup.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page
      .getByRole('button', { name: remote.frontmatter.title, exact: true })
      .click();
    // The confirmed copy stays on the draft, so returning offers it again.
    await page
      .locator('.cms-draft-offer')
      .getByRole('button', { name: '還原草稿', exact: true })
      .click();
    await page.getByRole('button', { name: '比較版本', exact: true }).click();
    await review
      .getByRole('region', { name: '本地內容正文', exact: true })
      .getByText('Newer words after copy sent.', { exact: false })
      .waitFor();
    await review
      .getByRole('region', { name: '磁碟版本正文', exact: true })
      .getByText('Second remote version.', { exact: false })
      .waitFor();
    const adopt = review.getByRole('button', {
      name: '採用磁碟版本',
      exact: true,
    });
    // Since aba6ec51 a conflict is found by synchronizing revisions and a
    // definite revision rejection is dropped, so no request is left to replay.
    const conflicted = (await draftRecords()).find(
      (draft) => draft.page === original.id && !draft.retained
    );
    assert(conflicted.markdown.includes('Newer words after copy sent.'));
    assert.equal(conflicted.pendingSave, undefined);
    const beforeAdoptionWrites = writes;
    const retainedBeforeCancel = (await draftRecords()).filter(
      (draft) => draft.page === original.id && draft.retained
    );
    acceptDialogs = false;
    await adopt.click();
    acceptDialogs = true;
    assert(
      (
        await review
          .getByRole('region', { name: '本地內容正文', exact: true })
          .textContent()
      ).includes('Newer words after copy sent.')
    );
    assert.deepEqual(
      (await draftRecords()).filter(
        (draft) => draft.page === original.id && draft.retained
      ),
      retainedBeforeCancel,
      'cancel preserves all existing backups without adding or changing one'
    );

    const rejectRead = (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Fixture disk read unavailable' }),
      });
    await page.route('**/api/workspace/page?id=*', rejectRead);
    await adopt.click();
    // The conflict actions now share the error box, so match its message.
    await page
      .locator('.cms-error')
      .filter({ hasText: '無法採用磁碟版本：Fixture disk read unavailable' })
      .waitFor();
    await page.unroute('**/api/workspace/page?id=*', rejectRead);
    assert(
      (
        await review
          .getByRole('region', { name: '本地內容正文', exact: true })
          .textContent()
      ).includes('Newer words after copy sent.')
    );

    let releaseAdoption, adoptionStarted;
    const adoptionGate = new Promise((resolve) => {
      releaseAdoption = resolve;
    });
    const adopting = new Promise((resolve) => {
      adoptionStarted = resolve;
    });
    const slowAdoption = async (route) => {
      const response = await route.fetch();
      adoptionStarted();
      await adoptionGate;
      await route.fulfill({ response });
    };
    await page.route('**/api/workspace/page?id=*', slowAdoption);
    await adopt.click();
    await adopting;
    await page
      .locator('[data-slate-string]')
      .filter({ hasText: 'Newer words after copy sent.' })
      .click();
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+ArrowRight' : 'End'
    );
    await page.keyboard.type(' Edit during adoption.');
    await review
      .getByRole('region', { name: '本地內容正文', exact: true })
      .getByText('Edit during adoption.', { exact: false })
      .waitFor();
    releaseAdoption();
    await page
      .getByText(
        /無法採用磁碟版本：(?:草稿已變更|讀取期間又有修改|保留期間又有修改)/
      )
      .waitFor();
    await page.unroute('**/api/workspace/page?id=*', slowAdoption);
    for (let attempt = 0; ; attempt++) {
      if (
        (await draftRecords()).some(
          (draft) =>
            draft.page === original.id &&
            !draft.retained &&
            draft.markdown.includes('Edit during adoption.')
        )
      )
        break;
      if (attempt > 80)
        throw new Error('Latest adoption edit was not retained');
      await delay(50);
    }
    await adopt.click();
    await page.locator('.cms-save-status[data-state="saved"]').waitFor();
    await page
      .locator('.cms-draft-offer')
      .getByText('這是採用磁碟版本前保留的內容', { exact: false })
      .waitFor();
    assert.equal(await review.count(), 0);
    assert.equal(
      writes,
      beforeAdoptionWrites,
      'adopting disk must not POST the original failed request'
    );
    assert.equal(
      (await api(`page?id=${original.id}`)).post.revision,
      remote.revision
    );
    // The archived copy has a retained: session. A draft written during the
    // adoption is also marked retained, so on a slow runner both can hold the
    // edit; look for the archive itself.
    const retained = (await draftRecords()).find(
      (draft) =>
        draft.page === original.id &&
        draft.retained &&
        draft.session.startsWith('retained:') &&
        draft.markdown.includes('Edit during adoption.')
    );
    assert(retained, 'the edit made during adoption is archived');
    assert.equal(retained.pendingSave, undefined);
    assert.equal(retained.recoveryCopy.confirmed.id, recovered.id);

    await page.reload();
    await page.getByLabel('筆記標題', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'MDX 原始碼', exact: true }).click();
    assert((await source.textContent()).includes('Second remote version.'));
    assert(!(await source.textContent()).includes('Edit during adoption.'));
    await page.locator('.cms-draft-offer').waitFor();
    await delay(1100);
    assert.equal(writes, beforeAdoptionWrites);
    assert((await source.textContent()).includes('Second remote version.'));

    // Continuing to edit the adopted version must not overwrite the retained local slot.
    await source.fill(
      `${remote.markdown}\nEditing the accepted disk version.\n`
    );
    for (let attempt = 0; ; attempt++) {
      if (
        (await api(`page?id=${original.id}`)).post.markdown.includes(
          'Editing the accepted disk version.'
        )
      )
        break;
      if (attempt > 80) throw new Error('Accepted disk edit did not save');
      await delay(100);
    }
    await page.locator('.cms-save-status[data-state="saved"]').waitFor();
    assert.deepEqual(
      (await draftRecords()).find((draft) => draft.key === retained.key),
      retained
    );
    const acceptedEdit = (await api(`page?id=${original.id}`)).post;
    await page.getByRole('button', { name: '還原草稿', exact: true }).click();
    await page.getByRole('button', { name: '比較版本', exact: true }).click();
    await review
      .getByRole('region', { name: '本地內容正文', exact: true })
      .getByText('Edit during adoption.', { exact: false })
      .waitFor();
    assert.equal(
      (await api(`page?id=${original.id}`)).post.revision,
      acceptedEdit.revision
    );

    // Manual merge proposals remain independent and recover across reload before applying.
    const beforeMergeWrites = writes;
    await review.getByRole('button', { name: '手動合併', exact: true }).click();
    const merger = page.getByRole('region', { name: '人工合併', exact: true });
    const mergeSource = merger.getByLabel('MDX 原始碼', { exact: true });
    let combinedBody = `${acceptedEdit.markdown}\nLocal words must remain.\nNewer words after copy sent. Edit during adoption.\nCombined final.\n`;
    const combinedMetadata = {
      ...acceptedEdit.frontmatter,
      custom: { keep: ['中文', 'English', 'merged'] },
      tags: ['local', 'remote'],
      newEmpty: '',
      newNull: null,
    };
    delete combinedMetadata.description;
    await mergeSource.fill(combinedBody);
    await merger.getByText('進階：合併屬性（JSON）', { exact: true }).click();
    await merger
      .getByLabel('合併屬性 JSON', { exact: true })
      .fill(JSON.stringify(combinedMetadata, null, 2));
    for (let attempt = 0; ; attempt++) {
      if (
        (await draftRecords()).some(
          (draft) =>
            !draft.retained &&
            draft.mergeDraft?.markdown === combinedBody &&
            JSON.parse(draft.mergeDraft.metadataText).newEmpty === ''
        )
      )
        break;
      if (attempt > 80) throw new Error('Merge proposal was not persisted');
      await delay(50);
    }
    await merger.getByText('合併提案已暫存在此裝置', { exact: true }).waitFor();
    assert.equal(writes, beforeMergeWrites);
    assert.equal(
      (await api(`page?id=${original.id}`)).post.revision,
      acceptedEdit.revision
    );
    await page.reload();
    // A draft holding a merge proposal is likewise offered, not auto-applied.
    await page.locator('.cms-draft-offer').waitFor();
    assert.equal(await merger.count(), 0);
    await page
      .locator('.cms-draft-offer')
      .getByRole('button', { name: '還原草稿', exact: true })
      .click();
    await merger.waitFor();
    assert((await mergeSource.textContent()).includes('Combined final.'));
    await merger.getByText('進階：合併屬性（JSON）', { exact: true }).click();
    const metadataEditor = merger.getByLabel('合併屬性 JSON', { exact: true });
    assert.deepEqual(
      JSON.parse(await metadataEditor.inputValue()),
      combinedMetadata
    );
    const sourceProposal = (await draftRecords()).find(
      (draft) => !draft.retained && draft.mergeDraft
    ).mergeDraft;
    await page.getByRole('button', { name: 'MDX 原始碼', exact: true }).click();
    await page
      .locator('.cms-source-host')
      .getByLabel('MDX 原始碼', { exact: true })
      .fill(`${sourceProposal.sourceMarkdown}\nChanged source during merge.\n`);
    const beforeSourceChangeDialog = dialogCount;
    await merger
      .getByRole('button', { name: '確認合併並儲存', exact: true })
      .click();
    await merger
      .getByRole('alert')
      .getByText('原編輯器內容已變更', { exact: false })
      .waitFor();
    assert.equal(dialogCount, beforeSourceChangeDialog);
    assert.equal(writes, beforeMergeWrites);
    await merger
      .getByRole('button', { name: '更新比較基準並保留提案', exact: true })
      .click();
    await merger.getByRole('alert').waitFor({ state: 'detached' });
    assert((await mergeSource.textContent()).includes('Combined final.'));
    combinedBody += '\nChanged source during merge.\n';
    await mergeSource.fill(combinedBody);
    await metadataEditor.fill('{broken');
    await merger
      .getByRole('alert')
      .getByText('不是有效的 JSON', { exact: false })
      .waitFor();
    assert.equal(
      await merger
        .getByRole('button', { name: '確認合併並儲存', exact: true })
        .isEnabled(),
      false
    );
    await metadataEditor.fill(
      JSON.stringify({ ...combinedMetadata, id: 'other' })
    );
    await merger
      .getByRole('alert')
      .getByText('須沿用磁碟版本', { exact: false })
      .waitFor();
    await metadataEditor.fill(JSON.stringify(combinedMetadata, null, 2));
    acceptDialogs = false;
    await merger
      .getByRole('button', { name: '確認合併並儲存', exact: true })
      .click();
    acceptDialogs = true;
    assert.equal(writes, beforeMergeWrites);
    const beforeShortcutDialog = dialogCount;
    acceptDialogs = false;
    await metadataEditor.focus();
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+s' : 'Control+s'
    );
    acceptDialogs = true;
    assert.equal(dialogCount, beforeShortcutDialog + 1);
    assert.equal(writes, beforeMergeWrites);
    await mergeSource.fill('<Callout>\nMissing close');
    await merger
      .getByRole('button', { name: '確認合併並儲存', exact: true })
      .click();
    await merger
      .getByRole('alert')
      .getByText('合併尚未送出', { exact: false })
      .waitFor();
    assert.equal(
      (await api(`page?id=${original.id}`)).post.revision,
      acceptedEdit.revision
    );
    assert.equal(writes, beforeMergeWrites);
    await mergeSource.fill(combinedBody);

    const updatedRemote = (
      await api('page', {
        path: acceptedEdit.path,
        revision: acceptedEdit.revision,
        frontmatter: {
          custom: { keep: ['中文', 'English'], remoteAdded: true },
        },
        markdown: `${acceptedEdit.markdown}\nExternal during merge.\n`,
      })
    ).post;
    await merger
      .getByRole('button', { name: '確認合併並儲存', exact: true })
      .click();
    await merger
      .getByRole('alert')
      .getByText('磁碟版本已更新', { exact: false })
      .waitFor();
    assert((await mergeSource.textContent()).includes('Combined final.'));
    assert.deepEqual(
      JSON.parse(await metadataEditor.inputValue()),
      combinedMetadata
    );
    assert.equal(
      (await api(`page?id=${original.id}`)).post.revision,
      updatedRemote.revision
    );
    assert.equal(writes, beforeMergeWrites);
    await merger
      .getByRole('button', { name: '更新比較基準並保留提案', exact: true })
      .click();
    await merger
      .getByText(updatedRemote.revision.slice(0, 12), { exact: true })
      .waitFor();
    assert((await mergeSource.textContent()).includes('Combined final.'));
    assert.deepEqual(
      JSON.parse(await metadataEditor.inputValue()),
      combinedMetadata
    );
    combinedBody += '\nExternal during merge.\n';
    combinedMetadata.custom.remoteAdded = true;
    await mergeSource.fill(combinedBody);
    await metadataEditor.fill(JSON.stringify(combinedMetadata, null, 2));
    await merger.getByText('合併提案已暫存在此裝置', { exact: true }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1
      ),
      false
    );
    await page.screenshot({
      path: `agent-screenshots/merge-${engine.name()}-mobile.png`,
      fullPage: true,
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    const mergeRequests = [];
    let loseMergeAcknowledgement = true;
    let mergeResponseLost = false;
    let mergeResponseStatus;
    const mergeSave = async (route) => {
      mergeRequests.push(route.request().postDataJSON());
      if (loseMergeAcknowledgement) {
        loseMergeAcknowledgement = false;
        mergeResponseStatus = (await route.fetch()).status();
        await route.abort('failed');
        mergeResponseLost = true;
      } else await route.continue();
    };
    await page.route('**/api/workspace/save', mergeSave);
    await merger
      .getByRole('button', { name: '確認合併並儲存', exact: true })
      .click();
    const saveFailure = page.getByRole('alert', {
      name: '待確認儲存',
      exact: true,
    });
    await merger.waitFor({ state: 'detached' });
    for (let attempt = 0; !mergeResponseLost; attempt++) {
      if (attempt > 80)
        throw new Error(
          'Merged save did not reach the acknowledgement boundary'
        );
      await delay(100);
    }
    assert.equal(mergeResponseStatus, 200);
    await saveFailure
      .getByRole('button', { name: '重試儲存', exact: true })
      .waitFor();
    assert.equal(await merger.count(), 0);
    assert.equal(mergeRequests.length, 1);
    assert.match(mergeRequests[0].requestId, /^[0-9a-f-]{36}$/);
    assert.equal(mergeRequests[0].revision, updatedRemote.revision);
    const committedMerge = (await api(`page?id=${original.id}`)).post;
    assert.equal(committedMerge.markdown, combinedBody);
    assert.deepEqual(
      committedMerge.frontmatter.custom,
      combinedMetadata.custom
    );
    assert.deepEqual(committedMerge.frontmatter.tags, combinedMetadata.tags);
    assert.equal(committedMerge.frontmatter.newNull, null);
    assert.equal(committedMerge.frontmatter.newEmpty, '');
    assert.equal(committedMerge.frontmatter.customNull, null);
    assert.equal(committedMerge.frontmatter.customEmpty, '');
    assert.equal(
      Object.hasOwn(committedMerge.frontmatter, 'description'),
      false
    );
    assert.deepEqual(
      committedMerge.frontmatter.alias,
      original.frontmatter.alias
    );
    const mergedSource = page.getByLabel('MDX 原始碼', { exact: true });
    await mergedSource.fill(`${combinedBody}\nNewer after merged submit.\n`);
    for (let attempt = 0; ; attempt++) {
      if (
        (await draftRecords()).some(
          (draft) =>
            !draft.retained &&
            draft.pendingSave?.requestId === mergeRequests[0].requestId &&
            draft.markdown.includes('Newer after merged submit.')
        )
      )
        break;
      if (attempt > 80)
        throw new Error('Newer merged source draft was not persisted');
      await delay(50);
    }
    await page.reload();
    await saveFailure
      .getByRole('button', { name: '重試儲存', exact: true })
      .click();
    for (let attempt = 0; ; attempt++) {
      if (
        (await api(`page?id=${original.id}`)).post.markdown.includes(
          'Newer after merged submit.'
        )
      )
        break;
      if (attempt > 80)
        throw new Error('Retry did not save newer merged source');
      await delay(100);
    }
    await page.locator('.cms-save-status[data-state="saved"]').waitFor();
    assert.equal(mergeRequests.length, 3);
    assert.deepEqual(mergeRequests[1], mergeRequests[0]);
    assert.notEqual(mergeRequests[2].requestId, mergeRequests[0].requestId);
    const finalMerge = (await api(`page?id=${original.id}`)).post;
    assert.deepEqual(finalMerge.frontmatter.custom, combinedMetadata.custom);
    assert.equal(finalMerge.frontmatter.newNull, null);
    assert.equal(finalMerge.frontmatter.newEmpty, '');
    const mergeBackup = (await draftRecords()).find(
      (draft) =>
        draft.page === original.id &&
        draft.retained &&
        draft.mergeDraft?.markdown === combinedBody
    );
    assert(mergeBackup);
    assert.equal(mergeBackup.pendingSave, undefined);
    assert(mergeBackup.markdown.includes('Edit during adoption.'));
    await page.unroute('**/api/workspace/save', mergeSave);
    assert.deepEqual(errors, []);
    await browser.close();
    browser = undefined;
    console.log(
      `${engine.name()}: comparison, copies, disk adoption and manual merge proposals, reload, stale revisions, protected metadata and lost acknowledgement recovery passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/conflicts-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  await terminateServer();
  await rm(root, { recursive: true, force: true });
}
