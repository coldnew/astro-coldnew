import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';

/**
 * Right-click a selected GitHub repository URL (or a link to one) and turn
 * it into a GitHub card. GitHub itself is faked inside the server process.
 */
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-github-convert-'))
);
const pages = path.join(root, 'pages');
let server, browser;
try {
  await mkdir(pages);
  await writeFile(
    path.join(pages, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  const bootstrap = path.join(root, 'server.mjs');
  await writeFile(
    bootstrap,
    `const original=globalThis.fetch;globalThis.fetch=async(input,options)=>{const u=new URL(String(input));if(u.hostname==='api.github.com'){if(u.pathname.endsWith('/missing'))return new Response('',{status:404});const name=u.pathname.split('/').at(-1);return Response.json({full_name:'coldnew/'+name,private:false,description:'Repo '+name,stargazers_count:42,forks_count:3,language:'Rust',license:{spdx_id:'MIT'},archived:false,owner:{avatar_url:''}});}if(u.hostname==='avatars.githubusercontent.com')return new Response('',{status:404});return original(input,options);};await import(${JSON.stringify(pathToFileURL(path.resolve('scripts/notes-server.ts')).href)});`
  );
  const finder = createServer();
  await new Promise((r) => finder.listen(0, '127.0.0.1', r));
  const port = finder.address().port;
  await new Promise((r) => finder.close(r));
  const origin = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['--import', 'tsx', bootstrap], {
    env: {
      ...process.env,
      WORKSPACE_DIR: root,
      PUBLICATION_DIR: path.join(root, 'publications'),
      NOTES_HOST: '127.0.0.1',
      NOTES_PORT: String(port),
      NOTES_FINANCE_AUTOSYNC: '0',
    },
    detached: true,
    stdio: 'pipe',
  });
  let logs = '';
  server.stderr.on('data', (c) => (logs += c));
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {}
    if (i > 160 || server.exitCode !== null) throw Error(logs);
    await delay(100);
  }
  const api = async (route, body) => {
    const response = await fetch(`${origin}/api/workspace/${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    const data = await response.json();
    assert(response.ok, JSON.stringify(data));
    return data;
  };

  for (const engine of [chromium, firefox].filter((e) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox')
      .split(',')
      .includes(e.name())
  )) {
    const name = engine.name();
    const note = (
      await api('page', {
        frontmatter: { title: `GitHub 轉換 ${name}`, workspaceId: 'personal' },
        markdown: [
          'https://github.com/coldnew/alone',
          '',
          '參考 https://github.com/coldnew/inline 的做法。',
          '',
          '個人頁 https://github.com/octocat 不是 repo。',
          '',
          '請看[壞掉的專案](https://github.com/coldnew/missing)。',
          '',
          // Inline code is never a link: the block menu handles it.
          'clone `https://github.com/coldnew/typed` 之後',
          '',
        ].join('\n'),
      })
    ).post;
    const disk = async () => (await api(`page?id=${note.id}`)).post.markdown;
    const until = async (check) => {
      for (let i = 0; ; i++) {
        const markdown = await disk();
        if (check(markdown)) return markdown;
        if (i > 150) throw new Error(markdown);
        await delay(100);
      }
    };
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(
      `${origin}/app?workspace=personal&path=${encodeURIComponent(note.path)}`
    );
    const leaf = (text) =>
      page.locator('[data-slate-string]').filter({ hasText: text }).first();
    await leaf('參考').waitFor();
    /** Selects `text` inside the leaf containing it, then right-clicks it. */
    const rightClick = async (text, target) => {
      await page.evaluate((text) => {
        for (const node of document.querySelectorAll('[data-slate-string]')) {
          const textNode = node.firstChild;
          const start = textNode?.textContent?.indexOf(text) ?? -1;
          if (start < 0) continue;
          node.closest('[contenteditable="true"]')?.focus();
          window
            .getSelection()
            ?.setBaseAndExtent(textNode, start, textNode, start + text.length);
          return;
        }
        throw new Error(`No text ${text}`);
      }, text);
      await delay(150);
      await (target ?? leaf(text)).click({ button: 'right' });
      // The context menu, not the workspace menu that shares the role.
      const menu = page.locator('.cms-context-menu[role="menu"]');
      await menu.waitFor();
      return menu;
    };
    const convertItem = (menu) =>
      menu.getByRole('menuitem', { name: '轉成 GitHub 卡片' });

    // A paragraph that is only the URL becomes the card.
    let menu = await rightClick('https://github.com/coldnew/alone');
    await convertItem(menu).click();
    await page
      .locator('.cms-github')
      .filter({ hasText: 'Repo alone' })
      .waitFor();
    let markdown = await until((text) =>
      text.includes('<GitHubCard url="https://github.com/coldnew/alone"')
    );
    assert(!markdown.includes('\nhttps://github.com/coldnew/alone\n'));
    assert.match(markdown, /stars="42"/);

    // A URL inside a sentence keeps the sentence; the card goes below it.
    menu = await rightClick('https://github.com/coldnew/inline');
    await convertItem(menu).click();
    markdown = await until((text) =>
      text.includes('<GitHubCard url="https://github.com/coldnew/inline"')
    );
    assert(
      markdown.indexOf('參考 https://github.com/coldnew/inline 的做法。') <
        markdown.indexOf('<GitHubCard url="https://github.com/coldnew/inline"')
    );

    // A profile URL is not a repository: no card item.
    menu = await rightClick('https://github.com/octocat');
    await menu.waitFor();
    assert.equal(await convertItem(menu).count(), 0);
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });

    // A selected link to a repo converts too; a failed fetch still makes the
    // card and says why.
    menu = await rightClick(
      '壞掉的專案',
      page.locator('a').filter({ hasText: '壞掉的專案' })
    );
    await convertItem(menu).click();
    await page
      .locator('.cms-error')
      .filter({ hasText: '已建立 GitHub 卡片，但未能讀取 repo 資料' })
      .waitFor();
    markdown = await until((text) =>
      text.includes('<GitHubCard url="https://github.com/coldnew/missing"')
    );
    assert(
      markdown.includes(
        '請看[壞掉的專案](https://github.com/coldnew/missing)。'
      )
    );

    // A URL that is plain text, not a link, uses the block menu.
    menu = await rightClick('https://github.com/coldnew/typed');
    assert.equal(await menu.getAttribute('aria-label'), '區塊操作');
    await convertItem(menu).click();
    markdown = await until(
      (text) =>
        text.includes('<GitHubCard url="https://github.com/coldnew/typed"') &&
        text.includes('clone `https://github.com/coldnew/typed` 之後')
    );

    // One undo removes the last card again.
    await page.evaluate(() => window.getSelection()?.removeAllRanges());
    await page.locator('.cms-format-toolbar').waitFor({ state: 'hidden' });
    await leaf('參考').click();
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+z' : 'Control+z'
    );
    markdown = await until(
      (text) =>
        !text.includes('coldnew/typed"') &&
        text.includes('clone `https://github.com/coldnew/typed` 之後')
    );
    assert(
      markdown.includes('<GitHubCard url="https://github.com/coldnew/missing"')
    );
    assert.deepEqual(errors, []);
    await browser.close();
    browser = undefined;
    console.log(
      `${name}: right-click converts a selected GitHub repo URL or link into a card (replace / insert below / failed fetch), ignores non-repo URLs, undo works.`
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
