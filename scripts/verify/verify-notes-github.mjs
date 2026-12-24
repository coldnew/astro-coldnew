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
import { pathToFileURL } from 'node:url';
import { chromium, firefox } from 'playwright';
import sharp from 'sharp';
import {
  atomicJson,
  createPublicationStore,
} from '../publish/publication-store.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-github-'))
);
const pages = path.join(root, 'pages'),
  publicationRoot = path.join(root, 'publications');
let server, browser;
try {
  await mkdir(pages);
  await writeFile(
    path.join(pages, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  const png = await sharp({
    create: { width: 128, height: 128, channels: 3, background: '#2463eb' },
  })
    .png()
    .toBuffer();
  const control = path.join(root, 'github-control.json');
  const startedFile = path.join(root, 'github-started');
  await atomicJson(control, { hold: false });
  const bootstrap = path.join(root, 'server.mjs');
  await writeFile(
    bootstrap,
    `import {readFile,writeFile} from "node:fs/promises";const control=${JSON.stringify(control)},startedFile=${JSON.stringify(startedFile)};const original=globalThis.fetch;globalThis.fetch=async(input,options)=>{const u=new URL(String(input));if(u.hostname==='api.github.com'){if(JSON.parse(await readFile(control,'utf8')).hold){await writeFile(startedFile,'started');while(JSON.parse(await readFile(control,'utf8')).hold)await new Promise(resolve=>setTimeout(resolve,25));}if(u.pathname.endsWith('/missing'))return new Response('',{status:404});if(u.pathname.endsWith('/limited'))return new Response('',{status:429});const name=u.pathname.split('/').at(-1);return Response.json({full_name:'coldnew/'+name,private:false,description:'A compact repo with <literal> content',stargazers_count:1234,forks_count:0,language:'TypeScript',license:{spdx_id:'MIT'},archived:name==='other',owner:{avatar_url:'https://avatars.githubusercontent.com/u/123'}});}if(u.hostname==='avatars.githubusercontent.com')return new Response(Buffer.from(${JSON.stringify(png.toString('base64'))},'base64'),{headers:{'content-type':'image/png'}});return original(input,options);};await import(${JSON.stringify(pathToFileURL(path.resolve('scripts/notes-server.ts')).href)});`
  );
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  server = spawn(
    'rtk',
    ['proxy', process.execPath, '--import', 'tsx', bootstrap],
    {
      env: {
        ...process.env,
        WORKSPACE_DIR: root,
        PUBLICATION_DIR: publicationRoot,
        NOTES_HOST: '127.0.0.1',
        NOTES_PORT: String(port),
        NOTES_FINANCE_AUTOSYNC: '0',
      },
      detached: true,
      stdio: 'pipe',
    }
  );
  let logs = '';
  server.stdout.on('data', (chunk) => {
    logs += chunk;
  });
  server.stderr.on('data', (chunk) => {
    logs += chunk;
  });
  for (let i = 0; ; i++) {
    try {
      if (
        logs.includes(`Notes server: ${origin} (workspace: ${pages}`) &&
        (await fetch(`${origin}/api/workspace/pages`)).ok
      )
        break;
    } catch {}
    if (i > 160 || server.exitCode !== null) throw new Error(logs);
    await delay(100);
  }
  const api = async (route, body) => {
    const response = await fetch(`${origin}/api/workspace/${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    const value = await response.json();
    assert(response.ok, JSON.stringify(value));
    return value;
  };
  const publications = createPublicationStore(publicationRoot, {
    notesRoot: pages,
  });
  for (const engine of [chromium, firefox].filter((engine) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox')
      .split(',')
      .includes(engine.name())
  )) {
    const name = engine.name();
    const note = (
      await api('page', {
        frontmatter: {
          title: `GitHub ${name}`,
          workspaceId: 'blog',
          date: '2026-11-10',
          custom: { keep: true },
        },
        markdown: '\n',
      })
    ).post;
    const current = async () => (await api(`page?id=${note.id}`)).post;
    const until = async (check) => {
      for (let i = 0; ; i++) {
        const post = await current();
        if (check(post.markdown)) return post;
        if (i > 120) throw new Error(post.markdown);
        await delay(100);
      }
    };
    browser = await engine.launch(
      name === 'firefox'
        ? { firefoxUserPrefs: { 'dom.serviceWorkers.enabled': false } }
        : {}
    );
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    page.setDefaultTimeout(20000);
    const errors = [],
      remote = [],
      staleWrites = [];
    let guardStale = false;
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => {
      if (
        /^https:\/\/(?:api\.github\.com|avatars\.githubusercontent\.com)/.test(
          request.url()
        )
      )
        remote.push(request.url());
    });
    page.on('request', (request) => {
      if (
        guardStale &&
        request.method() === 'POST' &&
        /\/api\/workspace\/(?:save|page)$/.test(new URL(request.url()).pathname)
      ) {
        const source = request.postDataJSON()?.markdown ?? '';
        if (
          source.includes('coldnew/example') &&
          source.includes('A compact repo')
        )
          staleWrites.push(source);
      }
    });
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
    );
    const paragraph = page
      .locator('.yoopta-editor [data-element-type="paragraph"]')
      .first();
    await paragraph.waitFor();
    await paragraph.click();
    // GitHub cards are made from 連結 (/github finds it).
    await page.keyboard.type('/github', { delay: 40 });
    await page
      .locator('.cms-slash-menu')
      .filter({ hasText: '選擇顯示為連結或卡片' })
      .waitFor();
    await page.keyboard.press('Enter');
    const link = page.getByLabel('連結網址', { exact: true });
    await link.waitFor();
    await page.waitForFunction(
      () => document.activeElement?.getAttribute('aria-label') === '連結網址'
    );
    const asCard = () =>
      page.getByRole('button', { name: '轉為卡片', exact: true }).click();
    const options = page.getByRole('dialog', {
      name: 'GitHub 卡片排版設定',
      exact: true,
    });
    const openOptions = async () => {
      if (!(await options.isVisible()))
        await page
          .getByRole('button', { name: 'GitHub 卡片排版', exact: true })
          .click();
      await options.waitFor();
    };
    // The card's own field, used later for 更換 repo.
    const input = page.getByLabel('GitHub repo 網址', { exact: true });
    const replaceRepo = async (url) => {
      await page
        .getByRole('button', { name: '更換 repo', exact: true })
        .click();
      // The click also makes the editor focus the block; the form takes focus
      // back shortly after. Text sent before that would land in the note.
      await page.waitForFunction(
        (element) => document.activeElement === element,
        await input.elementHandle()
      );
      await input.fill(url);
      assert.equal(await input.inputValue(), url);
      await input.press('Enter');
    };
    await link.fill('https://github.com/coldnew/missing');
    await asCard();
    await page
      .getByRole('alert')
      .filter({ hasText: '找不到公開 GitHub' })
      .waitFor();
    await link.fill('https://github.com/coldnew/example');
    await asCard();
    let saved = await until(
      (markdown) =>
        markdown.includes('stars="1234"') &&
        markdown.includes('avatar="/blog/_github/')
    );
    const card = page.getByRole('article', {
      name: 'GitHub repository coldnew/example',
      exact: true,
    });
    await card.waitFor();
    assert.equal(
      await card
        .getByRole('link', { name: '1234 stars', exact: true })
        .getAttribute('href'),
      'https://github.com/coldnew/example/stargazers'
    );
    await card.locator('img').evaluate((img) =>
      img.complete && img.naturalWidth
        ? null
        : new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = reject;
          })
    );
    const avatar = /avatar="\/blog\/_github\/([a-f0-9]{64})\.webp"/.exec(
      saved.markdown
    );
    assert(avatar);
    assert.equal(
      (await sharp(path.join(pages, '_github', `${avatar[1]}.webp`)).metadata())
        .width,
      96
    );
    assert.equal(await page.locator('.cms-github-tools').count(), 0);
    await openOptions();
    await options
      .getByRole('group', { name: 'GitHub 卡片對齊', exact: true })
      .getByRole('button', { name: '置中', exact: true })
      .click();
    await page
      .getByLabel('GitHub 卡片寬度', { exact: true })
      .selectOption('wide');
    saved = await until(
      (markdown) =>
        markdown.includes('align="center"') && markdown.includes('width="wide"')
    );
    await page.locator('.cms-save-status[data-state="saved"]').waitFor();
    await page.reload();
    await card.waitFor();
    assert.equal(await card.getAttribute('data-align'), 'center');
    assert.equal(await card.getAttribute('data-width'), 'wide');
    // A stale network response cannot replace later card properties.
    await rm(startedFile, { force: true });
    await atomicJson(control, { hold: true });
    const started = async () => {
      for (let attempt = 0; ; attempt++) {
        if (
          await readFile(startedFile, 'utf8')
            .then(() => true)
            .catch(() => false)
        )
          return;
        if (attempt > 120)
          throw new Error('GitHub fixture request did not reach the server');
        await delay(25);
      }
    };
    await openOptions();
    await page
      .getByRole('button', { name: '重新讀取 GitHub', exact: true })
      .click();
    await started();
    saved = await current();
    await api('page', {
      path: saved.path,
      revision: saved.revision,
      frontmatter: {},
      markdown: saved.markdown
        .replace('width="wide"', 'width="full"')
        .replace(/description="[^"]*"/, 'description="KEEP_EXTERNAL"'),
    });
    guardStale = true;
    // Load the new disk version while an old request is still outstanding.
    await page.reload();
    await page
      .locator('.github-card[data-width="full"]')
      .waitFor()
      .catch(async (error) => {
        console.error(
          'Reload diagnostics',
          JSON.stringify({
            source: (await current()).markdown,
            cards: await page.locator('.github-card').evaluateAll((nodes) =>
              nodes.map((node) => ({
                width: node.getAttribute('data-width'),
                text: node.textContent,
              }))
            ),
            alerts: await page.getByRole('alert').allTextContents(),
            main: (await page.locator('main').innerText()).slice(-1800),
          })
        );
        throw error;
      });
    await atomicJson(control, { hold: false });
    await until((markdown) => markdown.includes('width="full"'));
    await openOptions();
    await replaceRepo('https://github.com/coldnew/other');
    saved = await until(
      (markdown) =>
        markdown.includes('coldnew/other') && markdown.includes('archived')
    ).catch(async (error) => {
      console.error(
        'Replace diagnostics',
        JSON.stringify({
          alerts: await page.getByRole('alert').allTextContents(),
          forms: await page.locator('.cms-github').allTextContents(),
        })
      );
      throw error;
    });
    assert(
      !saved.markdown
        .split('\n')
        .filter((line) => !line.trimStart().startsWith('<GitHubCard '))
        .join('\n')
        .includes('github.com/coldnew/other'),
      'Editing the repository URL must not insert its text into the note'
    );
    const nextCard = page.getByRole('article', {
      name: 'GitHub repository coldnew/other',
      exact: true,
    });
    await nextCard.waitFor();
    await page.locator('.cms-save-status[data-state="saved"]').waitFor();
    await openOptions();
    await replaceRepo('https://github.com/coldnew/limited');
    await page.getByRole('alert').filter({ hasText: '讀取額度' }).waitFor();
    assert(
      await nextCard.isVisible(),
      'failed replacement preserves the old repo card'
    );
    await page.getByRole('button', { name: '取消更換', exact: true }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    for (const mode of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: mode });
      await nextCard.scrollIntoViewIfNeeded();
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        )
      );
      assert((await nextCard.boundingBox()).width <= 390);
      await mkdir('agent-screenshots', { recursive: true });
      await page.screenshot({
        path: `agent-screenshots/github-${name}-390-${mode}.png`,
      });
    }
    saved = await current();
    assert.deepEqual(saved.frontmatter.custom, { keep: true });
    const preview = await browser.newPage({
      javaScriptEnabled: false,
      viewport: { width: 390, height: 844 },
    });
    await preview.goto(`${origin}/preview?page=${encodeURIComponent(note.id)}`);
    await preview.locator('.github-card img').evaluate((img) =>
      img.complete && img.naturalWidth
        ? null
        : new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = reject;
          })
    );
    assert(
      (await preview.locator('.github-card').textContent()).includes(
        'TypeScript'
      )
    );
    await preview.close();
    await api('publish', { path: saved.path, revision: saved.revision });
    const entry = (await publications.manifest()).entries[note.id];
    const snapshot = await publications.snapshot(entry);
    assert(snapshot.assets.some((asset) => asset.path.startsWith('_github/')));
    const publicPreview = await browser.newPage({
      javaScriptEnabled: false,
      viewport: { width: 390, height: 844 },
    });
    await publicPreview.goto(
      `${origin}/preview/publication?page=${encodeURIComponent(note.id)}&snapshot=${entry.snapshot}`
    );
    await publicPreview.locator('.github-card img').evaluate((img) =>
      img.complete && img.naturalWidth
        ? null
        : new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = reject;
          })
    );
    assert(
      (await publicPreview.locator('.github-card').textContent()).includes(
        'Archived'
      )
    );
    assert(
      await publicPreview.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    await publicPreview.close();
    saved = await current();
    await api('page', {
      path: saved.path,
      revision: saved.revision,
      frontmatter: { locked: true },
      markdown: saved.markdown,
    });
    await page.reload();
    await nextCard.waitFor();
    assert.equal(
      await page
        .getByRole('button', { name: 'GitHub 卡片排版', exact: true })
        .count(),
      0
    );
    assert.equal(
      await page
        .getByRole('button', { name: '更換 repo', exact: true })
        .count(),
      0
    );
    assert.equal(
      (await publications.manifest()).entries[note.id].snapshot,
      entry.snapshot
    );
    await api('page', {
      frontmatter: { title: `Shared cards ${name}`, workspaceId: 'blog' },
      markdown: `${saved.markdown.replace('width="full"', 'width="compact"')}\n\n<XPostCard author="coldnew" handle="@coldnew" timestamp="2026-11-10" sourceUrl="https://x.com/coldnew/status/12345" fetchedAt="2026-11-10T00:00:00Z">\n\nA short external snapshot.\n\n</XPostCard>\n`,
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page
      .getByRole('navigation', { name: '筆記頁面', exact: true })
      .getByRole('button', { name: `Shared cards ${name}`, exact: true })
      .click();
    await page.locator('.x-post-card').waitFor();
    assert.equal(await page.locator('.external-card').count(), 2);
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const scheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.waitForFunction(
          (dark) =>
            document.documentElement.classList.contains('dark') === dark,
          scheme === 'dark'
        );
        const styles = await page.evaluate(() => {
          const gh = document.querySelector('.github-card');
          const tw = document.querySelector('.x-post-card');
          const ghStyle = getComputedStyle(gh);
          const twStyle = getComputedStyle(tw);
          const ghAvatar = getComputedStyle(
            gh.querySelector('.github-card-avatar')
          );
          const ghTitle = gh.querySelector('.github-card-title');
          return {
            ghMaxWidth: ghStyle.maxWidth,
            twMaxWidth: twStyle.maxWidth,
            ghBg: ghStyle.backgroundColor,
            twBg: twStyle.backgroundColor,
            ghRadius: ghStyle.borderRadius,
            ghAvatarRadius: ghAvatar.borderRadius,
            ghTitleText: ghTitle?.textContent,
            hasLangColor: Boolean(
              gh.querySelector('.github-card-language-color')
            ),
          };
        });
        assert.equal(styles.ghMaxWidth, styles.twMaxWidth);
        assert.equal(styles.ghRadius, '6px');
        assert.equal(styles.ghAvatarRadius, '4px');
        assert.equal(styles.ghTitleText, 'coldnew/other');
        assert.equal(styles.hasLangColor, true);
        if (scheme === 'dark') {
          assert.notEqual(
            styles.ghBg,
            styles.twBg,
            'GitHub dark card uses GitHub Primer dark background (#0d1117), not Twitter dark blue'
          );
        }
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth
          )
        );
        await page.screenshot({
          path: `agent-screenshots/shared-cards-${name}-${width}-${scheme}.png`,
          fullPage: true,
        });
      }
    }
    const trigger = page.getByRole('button', {
      name: 'GitHub 卡片排版',
      exact: true,
    });
    await trigger.focus();
    await page.keyboard.press('Enter');
    await options.waitFor();
    const optionsBox = await options.boundingBox();
    assert(
      optionsBox.x >= 0 &&
        optionsBox.x + optionsBox.width <= 390 &&
        optionsBox.y >= 0 &&
        optionsBox.y + optionsBox.height <= 900
    );
    await options.getByRole('button', { name: '置中', exact: true }).focus();
    await page.screenshot({
      path: `agent-screenshots/shared-card-options-${name}-390-dark.png`,
    });
    await page.keyboard.press('Escape');
    await options.waitFor({ state: 'hidden' });
    await page.waitForFunction(
      () =>
        document.activeElement?.getAttribute('aria-label') === 'GitHub 卡片排版'
    );
    assert.deepEqual(staleWrites, []);
    assert.deepEqual(remote, []);
    assert.deepEqual(errors, []);
    await browser.close();
    browser = undefined;
    console.log(
      `${name}: GitHub import/snapshot/readonly checks plus shared Twitter/GitHub computed UI at 1280/390px in both themes, compact controls and keyboard popover passed.`
    );
  }
} finally {
  await browser?.close();
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = new Promise((resolve) => server.once('close', resolve));
    process.kill(-server.pid, 'SIGTERM');
    await stopped;
  }
  await rm(root, { recursive: true, force: true });
}
