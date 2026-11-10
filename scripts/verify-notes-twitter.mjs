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
import { chromium } from 'playwright';
import sharp from 'sharp';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-twitter-'))
);
let server, browser;
const requests = [];
try {
  await mkdir(path.join(root, 'pages'), { recursive: true });
  const avatarPng = (
    await sharp({
      create: { width: 96, height: 96, channels: 3, background: '#1d9bf0' },
    })
      .png()
      .toBuffer()
  ).toString('base64');
  const bootstrap = path.join(root, 'bootstrap.mjs');
  await writeFile(
    bootstrap,
    `const original=globalThis.fetch;globalThis.fetch=async(input,options={})=>{const url=new URL(input instanceof Request?input.url:String(input));if(url.origin==='https://publish.x.com'){const source=new URL(url.searchParams.get('url'));const id=source.pathname.split('/').at(-1);process.send?.({type:'tweet',url:String(url)});if(id==='404')return new Response('gone',{status:404});return new Response(JSON.stringify({author_name:'Fetched Author',author_url:'https://x.com/fetched_author',html:'<blockquote class="twitter-tweet"><p>Original &amp; fetched post<br>Second &lt;unsafe&gt; {literal}<br><br><a href="https://example.com/article?a=1&amp;b=2">Read article</a> @fetched_author #筆記<br>Last line.</p>— Author <a href="https://x.com/fetched_author/status/'+id+'">March 21, 2006</a></blockquote>'}));}if(url.origin==='https://cdn.syndication.twimg.com'){process.send?.({type:'avatar-metadata'});return new Response(JSON.stringify({id_str:url.searchParams.get('id'),user:{screen_name:'fetched_author',profile_image_url_https:'https://pbs.twimg.com/profile_images/123/avatar.png'}}));}if(url.origin==='https://pbs.twimg.com'){process.send?.({type:'avatar-download'});return new Response(Buffer.from(${JSON.stringify(avatarPng)},'base64'),{headers:{'Content-Type':'image/png'}});}if(url.origin==='https://model.example'){process.send?.({type:'model',body:JSON.parse(options.body)});return new Response(JSON.stringify({choices:[{message:{content:'AI_IMPORT_SUMMARY'}}]}));}return original(input,options);};await import(${JSON.stringify(pathToFileURL(path.resolve('scripts/notes-server.ts')).href)});`
  );
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  const env = {
    WORKSPACE_DIR: root,
    PUBLICATION_DIR: path.join(root, 'publications'),
    GENERATED_CONTENT_DIR: path.join(root, 'generated/content'),
    BLOG_OUT_DIR: path.join(root, 'site'),
    NOTES_HOST: '127.0.0.1',
    NOTES_PORT: String(port),
  };
  server = spawn(process.execPath, ['--import', 'tsx', bootstrap], {
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  server.on('message', (message) => requests.push(message));
  let logs = '';
  server.stderr.on('data', (chunk) => (logs += chunk));
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {}
    if (i > 160) throw new Error(logs);
    await delay(100);
  }
  const api = async (route, body) => {
    const response = await fetch(`${origin}/api/workspace/${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    assert(response.ok, await response.clone().text());
    return response.json();
  };
  const source =
    '## Overview\n\nPRIVATE_SIBLING_MARKER\n\nBefore **https://x.com/fetched_author/status/23** after.\n\n[作者貼文](https://x.com/fetched_author/status/24)\n\n### Details\n\n' +
    Array.from({ length: 30 }, (_, i) => `Paragraph ${i}.\n`).join('\n') +
    '\n## End\n\nLast paragraph.\n\n#### Source-only heading\n\n```md\n# Not a real heading\n```\n';
  const initial = (
    await api('page', {
      path: 'twitter-fixture.mdx',
      frontmatter: {
        title: 'Twitter and document outline',
        workspaceId: 'blog',
      },
      markdown: source,
    })
  ).post;
  const read = async () => (await api('page?path=twitter-fixture.mdx')).post;
  const saved = async (predicate) => {
    for (let i = 0; ; i++) {
      const note = await read();
      if (predicate(note.markdown)) return note;
      if (i > 120)
        throw new Error(`Save not observed: ${note.markdown.slice(-1500)}`);
      await delay(100);
    }
  };
  browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  const page = await context.newPage();
  await page.context().route('https://example.com/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<title>Article fixture</title>',
    })
  );
  const cardHeights = [];
  const checkCard = async (target, screenshot) => {
    const card = target.locator('.x-post-card').first();
    await card.scrollIntoViewIfNeeded();
    await target.waitForFunction(() =>
      [...document.querySelectorAll('.x-post-card-avatar')]
        .filter((e) => e instanceof HTMLImageElement)
        .every((e) => e.complete && e.naturalWidth > 0)
    );
    assert.equal(await card.locator('img.x-post-card-avatar').count(), 1);
    const preset = await card.getAttribute('data-width');
    const cap = preset === 'wide' ? 641 : preset === 'full' ? Infinity : 441;
    assert((await card.boundingBox()).width <= cap);
    cardHeights.push({
      width: preset,
      height: (await card.boundingBox()).height,
    });
    assert.equal(
      await card.locator('.x-post-card-body > p').count(),
      2,
      'Native and MDX cards share paragraph boundaries'
    );
    assert.equal(
      await card
        .locator('.x-post-card-body a', { hasText: 'Read article' })
        .getAttribute('href'),
      'https://example.com/article?a=1&b=2'
    );
    assert.equal(
      await card
        .locator('.x-post-card-body a', { hasText: '@fetched_author' })
        .getAttribute('href'),
      'https://x.com/fetched_author'
    );
    assert.equal(
      await card
        .locator('.x-post-card-body a', { hasText: '#筆記' })
        .getAttribute('href'),
      'https://x.com/hashtag/%E7%AD%86%E8%A8%98'
    );
    assert.equal(await card.locator('a a').count(), 0);
    const geometry = await card.evaluate((el) => {
      const root = el.closest('.yoopta-editor,.prose');
      const avatar = el
        .querySelector('.x-post-card-avatar')
        .getBoundingClientRect();
      return {
        left: el.getBoundingClientRect().left,
        rootLeft: root?.getBoundingClientRect().left,
        rootWidth: root?.getBoundingClientRect().width,
        cardWidth: el.getBoundingClientRect().width,
        align: el.dataset.align,
        avatarWidth: avatar.width,
        fontSize: parseFloat(getComputedStyle(el).fontSize),
      };
    });
    assert(
      Math.abs(
        geometry.left -
          (geometry.rootLeft +
            (geometry.align === 'center'
              ? (geometry.rootWidth - geometry.cardWidth) / 2
              : geometry.align === 'right'
                ? geometry.rootWidth - geometry.cardWidth
                : 0))
      ) < 2,
      'Card follows its saved alignment within the article'
    );
    assert.equal(geometry.avatarWidth, 24);
    assert.equal(geometry.fontSize, 13);
    assert(
      (await card.locator('.x-post-card-body br').count()) >= 2,
      'Tweet line breaks survive static HTML minification'
    );
    assert.equal(
      await card
        .locator('.x-post-card-body a')
        .first()
        .evaluate((el) => getComputedStyle(el).color),
      'rgb(29, 155, 240)'
    );
    const [popup] = await Promise.all([
      target.waitForEvent('popup'),
      card.locator('.x-post-card-body a', { hasText: 'Read article' }).click(),
    ]);
    await popup.waitForLoadState('domcontentloaded');
    assert.equal(popup.url(), 'https://example.com/article?a=1&b=2');
    await popup.close();
    await mkdir('agent-screenshots', { recursive: true });
    await card.screenshot({
      path: `agent-screenshots/${screenshot}-desktop.png`,
    });
    await target.setViewportSize({ width: 390, height: 844 });
    await card.scrollIntoViewIfNeeded();
    assert(await card.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    await card.screenshot({
      path: `agent-screenshots/${screenshot}-mobile.png`,
    });
    await target.setViewportSize({ width: 1440, height: 1000 });
  };
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${origin}/app?workspace=blog&path=twitter-fixture.mdx`);
  const toc = page.getByRole('navigation', { name: '文件目錄', exact: true });
  await toc.waitFor();
  assert.deepEqual(await toc.locator(':scope > button').allTextContents(), [
    'Overview',
    'Details',
    'End',
    'Source-only heading',
  ]);
  assert.equal(
    await toc
      .getByRole('button', { name: 'Not a real heading', exact: true })
      .count(),
    0
  );
  await toc.getByRole('button', { name: 'End', exact: true }).click();
  await page.waitForFunction(
    () =>
      document.querySelector('.cms-outline-nav [aria-current]')?.textContent ===
      'End'
  );
  assert(
    (await toc.boundingBox()).y < 150,
    'Outline stays fixed while the document scrolls'
  );
  await toc
    .getByRole('button', { name: 'Source-only heading', exact: true })
    .click();
  const mdx = page.getByLabel('MDX 原始碼', { exact: true });
  await mdx.waitFor();
  await page.waitForFunction(
    (offset) =>
      Number(
        document.querySelector('.cms-mdx-source')?.dataset.selectionStart
      ) === offset,
    initial.markdown.indexOf('#### Source-only heading')
  );
  await page.getByRole('button', { name: '視覺編輯', exact: true }).click();
  assert.equal(
    (await read()).revision,
    initial.revision,
    'Outline navigation must not rewrite the note'
  );
  const endHeading = page
    .locator('[data-element-type="heading-two"]')
    .filter({ hasText: 'End' });
  await endHeading.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' updated');
  await toc.getByRole('button', { name: 'End updated', exact: true }).waitFor();
  await saved((body) => body.includes('## End updated'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: '文件目錄', exact: true }).click();
  await toc.waitFor();
  assert((await toc.boundingBox()).x >= 0);
  const toggle = page.getByRole('button', { name: '文件目錄', exact: true });
  await page.keyboard.press('Escape');
  assert(await toggle.evaluate((el) => document.activeElement === el));
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() =>
    document.activeElement?.closest('.cms-outline-nav')
  );
  await page.keyboard.press('Escape');
  await toggle.click();
  const outlineBox = await toc.boundingBox();
  assert(outlineBox);
  const outsideOutline = { x: 8, y: Math.max(1, outlineBox.y - 16) };
  assert(
    await toc.evaluate(
      (nav, point) =>
        !nav.contains(document.elementFromPoint(point.x, point.y)),
      outsideOutline
    ),
    'dismissal click must actually be outside the responsive outline'
  );
  await page.mouse.click(outsideOutline.x, outsideOutline.y);
  await toc.waitFor({ state: 'hidden' });
  await toggle.click();
  await page.getByRole('button', { name: 'AI 助手', exact: true }).focus();
  await toc.waitFor({ state: 'hidden' });
  await toggle.click();
  await toc.getByRole('button', { name: 'Overview', exact: true }).click();
  await toc.waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  const selectText = async (text) => {
    await page
      .locator('[data-element-type="paragraph"]')
      .filter({ hasText: text })
      .first()
      .scrollIntoViewIfNeeded();
    const points = await page
      .locator('.yoopta-editor')
      .evaluate((element, text) => {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const start = node.textContent.indexOf(text);
          if (start < 0) continue;
          const range = document.createRange();
          range.setStart(node, start);
          range.setEnd(node, start + text.length);
          const rect = range.getBoundingClientRect();
          return {
            x: rect.x + 0.5,
            right: rect.right - 0.5,
            y: rect.y + rect.height / 2,
          };
        }
        throw new Error('Selection text not found');
      }, text);
    await page.mouse.move(points.x, points.y);
    await page.keyboard.down('Alt');
    await page.mouse.down();
    await page.mouse.move(points.right, points.y, { steps: 12 });
    await page.mouse.up();
    await page.keyboard.up('Alt');
    await delay(200);
    assert.equal(
      await page.evaluate(() => window.getSelection().toString()),
      text
    );
  };
  const originalSelection = (await read()).markdown;
  await selectText('https://x.com/fetched_author/status/23');
  await page
    .getByRole('button', { name: 'AI 處理選取文字', exact: true })
    .click();
  await page.locator('.notes-twitter-preview .x-post-card').waitFor();
  assert.equal(
    await page
      .getByRole('button', { name: 'X／Twitter 貼文卡', exact: true })
      .getAttribute('aria-pressed'),
    'true'
  );
  assert.equal((await read()).markdown, originalSelection);
  assert.equal(requests.filter((r) => r.type === 'model').length, 0);
  await page
    .getByRole('button', { name: '以卡片取代選取連結', exact: true })
    .click();
  await saved(
    (body) =>
      body.includes('<XPostCard') &&
      !body.includes('**https://x.com/fetched_author/status/23**')
  );
  assert(
    await page
      .locator('[data-element-type="paragraph"]')
      .filter({ hasText: 'Before' })
      .count()
  );
  assert(
    await page
      .locator('[data-element-type="paragraph"]')
      .filter({ hasText: 'after.' })
      .count()
  );
  await page.locator('[data-element-type="paragraph"]').first().click();
  await page.keyboard.press('ControlOrMeta+z');
  await saved((body) => body === originalSelection);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await saved((body) => body.includes('<XPostCard'));
  await page.keyboard.press('ControlOrMeta+z');
  await saved((body) => body === originalSelection);
  await selectText('作者貼文');
  await page
    .getByRole('button', { name: 'AI 處理選取文字', exact: true })
    .click();
  await page.locator('.notes-twitter-preview .x-post-card').waitFor();
  assert.equal(
    await page
      .getByRole('textbox', { name: 'X／Twitter 貼文網址', exact: true })
      .inputValue(),
    'https://x.com/fetched_author/status/24'
  );
  await page
    .getByRole('button', { name: '以卡片取代選取連結', exact: true })
    .click();
  await saved(
    (body) => body.includes('<XPostCard') && !body.includes('[作者貼文]')
  );
  await page.locator('[data-element-type="paragraph"]').first().click();
  await page.keyboard.press('ControlOrMeta+z');
  await saved((body) => body === originalSelection);
  const openTwitter = async () => {
    await page.getByRole('button', { name: 'AI 助手', exact: true }).click();
    await page
      .getByRole('button', { name: 'X／Twitter 貼文卡', exact: true })
      .click();
  };
  await openTwitter();
  const input = page.getByRole('textbox', {
    name: 'X／Twitter 貼文網址',
    exact: true,
  });
  const beforeCancel = await read();
  let release;
  const delayed = new Promise((resolve) => {
    release = resolve;
  });
  let started;
  const intercepted = new Promise((resolve) => {
    started = resolve;
  });
  await page.route('**/api/workspace/ai/twitter', async (route) => {
    started();
    await delayed;
    await route
      .fulfill({
        status: 502,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'DELAYED_OLD_RESPONSE' }),
      })
      .catch(() => {});
  });
  await input.fill('https://x.com/fetched_author/status/900');
  await page.getByRole('button', { name: '擷取貼文', exact: true }).click();
  await intercepted;
  await page.getByRole('button', { name: '取消擷取', exact: true }).click();
  release();
  await page.getByRole('alert').filter({ hasText: '已取消擷取' }).waitFor();
  await delay(150);
  assert.equal(await page.locator('.notes-twitter-preview').count(), 0);
  assert.equal((await read()).revision, beforeCancel.revision);
  assert(
    !(await page.locator('body').innerText()).includes('DELAYED_OLD_RESPONSE')
  );
  await page.unroute('**/api/workspace/ai/twitter');
  await input.fill('https://x.com/fetched_author/status/404');
  await page.getByRole('button', { name: '擷取貼文', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: '無法公開讀取' }).waitFor();
  const prior = await read();
  await input.fill('https://twitter.com/fetched_author/status/20?s=20');
  await page.getByRole('button', { name: '擷取貼文', exact: true }).click();
  await page.locator('.notes-twitter-preview .x-post-card').waitFor();
  assert.equal(
    (await read()).revision,
    prior.revision,
    'Fetching must not save'
  );
  assert(
    (
      await page.locator('.notes-twitter-preview .x-post-card').innerText()
    ).includes('Original & fetched post')
  );
  await page
    .getByRole('button', { name: '插入 X 貼文卡片', exact: true })
    .click();
  await saved((body) => body.includes('<XPostCard'));
  await page.locator('[data-knowledge="x-post"] .x-post-card').waitFor();
  await page.locator('[data-element-type="paragraph"]').first().click();
  await page.keyboard.press('ControlOrMeta+z');
  await saved((body) => !body.includes('<XPostCard'));
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await saved((body) => body.includes('<XPostCard'));
  const inserted = await read();
  await page.reload();
  await page.locator('[data-knowledge="x-post"] .x-post-card').waitFor();
  await delay(1100);
  assert.equal((await read()).revision, inserted.revision);
  assert(inserted.markdown.includes('avatar="/blog/_twitter/'));
  await checkCard(page, 'twitter-card-editor');
  const preview = await page.context().newPage();
  await preview.goto(
    `${origin}/preview?page=${encodeURIComponent(inserted.id)}`
  );
  await checkCard(preview, 'twitter-card-preview');
  await preview.close();
  const firstCard = page.locator('[data-knowledge="x-post"]').first();
  const layoutMenu = page.getByRole('dialog', {
    name: '貼文卡片排版設定',
    exact: true,
  });
  const openLayout = async () => {
    await firstCard
      .getByRole('button', { name: '貼文卡片排版', exact: true })
      .click();
    await layoutMenu.waitFor();
  };
  await openLayout();
  await layoutMenu.getByRole('button', { name: '置中', exact: true }).click();
  const centered = (await saved((body) => body.includes('align="center"')))
    .markdown;
  assert.equal(
    centered.replace(' align="center"', ''),
    inserted.markdown,
    'Alignment only changes an opening attribute'
  );
  await layoutMenu.getByLabel('卡片寬度', { exact: true }).selectOption('wide');
  await saved((body) => body.includes('width="wide"'));
  await layoutMenu.getByRole('button', { name: '靠右', exact: true }).click();
  await saved((body) => body.includes('align="right"'));
  await layoutMenu.getByLabel('卡片寬度', { exact: true }).selectOption('full');
  const full = (await saved((body) => body.includes('width="full"'))).markdown;
  await page.keyboard.press('Escape');
  await page.locator('[data-element-type="paragraph"]').first().click();
  await page.keyboard.press('ControlOrMeta+z');
  await saved(
    (body) => body.includes('width="wide"') && !body.includes('width="full"')
  );
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await saved((body) => body === full);
  await page.keyboard.press('ControlOrMeta+z');
  await saved((body) => body.includes('width="wide"'));
  await openLayout();
  await layoutMenu.getByRole('button', { name: '置中', exact: true }).click();
  await saved((body) => body.includes('align="center"'));
  await page.keyboard.press('Escape');
  const layoutSaved = await read();
  await page.reload();
  await firstCard.waitFor();
  await delay(1000);
  assert.equal((await read()).revision, layoutSaved.revision);
  await checkCard(page, 'twitter-layout-editor');
  const layoutPreview = await page.context().newPage();
  await layoutPreview.goto(
    `${origin}/preview?page=${encodeURIComponent(inserted.id)}`
  );
  await checkCard(layoutPreview, 'twitter-layout-preview');
  await layoutPreview.close();
  await page.setViewportSize({ width: 390, height: 844 });
  await openLayout();
  const layoutBox = await layoutMenu.boundingBox();
  assert(
    layoutBox.x >= 0 &&
      layoutBox.x + layoutBox.width <= 390 &&
      layoutBox.y >= 0 &&
      layoutBox.y + layoutBox.height <= 844
  );
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 1000 });
  const settings = await api('settings');
  await api('settings', {
    ...settings,
    enabled: true,
    model: 'fixture',
    endpoint: 'https://model.example/v1/chat/completions',
    apiKey: 'PRIVATE_TWITTER_TEST_KEY',
  });
  await openTwitter();
  await page.getByLabel(/同時請 AI 整理重點/).check();
  await page
    .getByRole('textbox', { name: 'X／Twitter 貼文網址', exact: true })
    .fill('https://x.com/fetched_author/status/21');
  await page.getByRole('button', { name: '擷取貼文', exact: true }).click();
  await page.getByLabel('貼文 AI 整理', { exact: true }).waitFor();
  assert.equal(
    await page.getByLabel('貼文 AI 整理', { exact: true }).inputValue(),
    'AI_IMPORT_SUMMARY'
  );
  assert(
    !JSON.stringify(
      requests.filter((request) => request.type === 'model')
    ).includes('PRIVATE_SIBLING_MARKER')
  );
  await page
    .getByRole('button', { name: '插入 X 貼文卡片', exact: true })
    .click();
  const final = await saved((body) =>
    body.replaceAll('\\', '').includes('AI_IMPORT_SUMMARY')
  );
  assert.equal(await page.locator('[data-knowledge="x-post"]').count(), 2);
  await toc.getByRole('button', { name: 'AI 整理', exact: true }).waitFor();
  await page.getByRole('button', { name: 'AI 助手', exact: true }).click();
  await page
    .getByRole('button', { name: 'X／Twitter 貼文卡', exact: true })
    .click();
  await page
    .getByRole('textbox', { name: 'X／Twitter 貼文網址', exact: true })
    .fill('https://x.com/fetched_author/status/22');
  await page.getByRole('button', { name: '擷取貼文', exact: true }).click();
  await page
    .getByRole('button', { name: '插入 X 貼文卡片', exact: true })
    .waitFor();
  const paragraph = page
    .locator('[data-element-type="paragraph"]')
    .filter({ hasText: 'Last paragraph.' });
  await paragraph.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' changed');
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('button')).some(
      (button) => button.textContent === '插入 X 貼文卡片' && button.disabled
    )
  );
  await page.getByRole('button', { name: '關閉 AI 助手', exact: true }).click();
  await saved((body) => body.includes('Last paragraph. changed'));
  await mkdir('agent-screenshots', { recursive: true });
  await page.screenshot({
    path: 'agent-screenshots/twitter-outline-desktop.png',
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: '文件目錄', exact: true }).click();
  await page.screenshot({
    path: 'agent-screenshots/twitter-outline-mobile.png',
  });
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('button', { name: 'MDX 原始碼', exact: true }).click();
  const expanded =
    (await read()).markdown +
    '\n\n' +
    Array.from(
      { length: 70 },
      (_, i) => `## Outline section ${i}\n\nSection body ${i}.`
    ).join('\n\n') +
    '\n';
  await mdx.fill(expanded);
  await saved((body) => body.includes('## Outline section 69'));
  await page.getByRole('button', { name: '視覺編輯', exact: true }).click();
  await page
    .locator('[data-element-type="heading-two"]')
    .filter({ hasText: 'Outline section 69' })
    .waitFor();
  await toc.evaluate((el) => {
    el.scrollTop = 0;
  });
  await page
    .locator('[data-element-type="heading-two"]')
    .filter({ hasText: 'Outline section 69' })
    .evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await page.waitForFunction(() => {
    const nav = document.querySelector('.cms-outline-nav');
    const active = nav?.querySelector('[aria-current]');
    if (active?.textContent !== 'Outline section 69') return false;
    const item = active.getBoundingClientRect(),
      bounds = nav.getBoundingClientRect();
    return (
      item.top >= bounds.top &&
      item.bottom <= bounds.bottom + 1 &&
      nav.scrollTop > 0
    );
  });
  assert.deepEqual(errors, []);
  const current = await read();
  await api('publish', {
    path: current.path,
    revision: current.revision,
    publicationRevision: null,
  });
  const command = async (args) => {
    const child = spawn(process.execPath, args, {
      env: { ...process.env, ...env },
      stdio: 'pipe',
    });
    let output = '';
    child.stdout.on(
      'data',
      (chunk) => (output = (output + chunk).slice(-5000))
    );
    child.stderr.on(
      'data',
      (chunk) => (output = (output + chunk).slice(-5000))
    );
    assert.equal(
      await new Promise((resolve) => child.on('exit', resolve)),
      0,
      output
    );
  };
  await command(['scripts/export-blog.mjs']);
  await command(['node_modules/astro/bin/astro.mjs', 'build']);
  const html = await readFile(
    path.join(root, 'site/blog/twitter-and-document-outline/index.html'),
    'utf8'
  );
  assert(
    html.includes('x-post-card') &&
      html.includes('Fetched Author') &&
      html.includes('AI_IMPORT_SUMMARY')
  );
  assert(
    !html.includes('PRIVATE_TWITTER_TEST_KEY') &&
      !html.includes('<unsafe>') &&
      !html.includes('platform.twitter.com/widgets.js')
  );
  assert(final.markdown.includes('fetchedAt='));
  assert(html.includes('/blog/_assets/') && !html.includes('/blog/_twitter/'));
  const staticPage = await page.context().newPage();
  await staticPage.route('https://twitter-static.test/**', async (route) => {
    const pathname = decodeURIComponent(
      new URL(route.request().url()).pathname
    );
    const file = path.join(
      root,
      'site',
      pathname === '/'
        ? 'blog/twitter-and-document-outline/index.html'
        : pathname.slice(1)
    );
    try {
      await route.fulfill({
        body: await readFile(file),
        contentType: file.endsWith('.css')
          ? 'text/css'
          : file.endsWith('.webp')
            ? 'image/webp'
            : 'text/html',
      });
    } catch {
      await route.fulfill({ status: 404, body: '' });
    }
  });
  await staticPage.goto('https://twitter-static.test/');
  await checkCard(staticPage, 'twitter-card-static');
  await staticPage.close();
  for (const preset of new Set(cardHeights.map((item) => item.width))) {
    const heights = cardHeights
      .filter((item) => item.width === preset)
      .map((item) => item.height);
    assert(
      Math.max(...heights) - Math.min(...heights) <= 2,
      'Editor, private preview and static card heights agree for each width'
    );
  }
  assert(requests.some((r) => r.type === 'avatar-download'));
  console.log(
    'Twitter import and outline: selected URL/named link auto-fetch and in-place conversion, public fetch tool, original/AI separation, acceptance, undo/redo, stale guard, reload, live headings, source jump, local avatars, clickable body/profile links, preserved line breaks, compact desktop/mobile cards and isolated static assets passed.'
  );
} catch (error) {
  if (browser) {
    const page = browser.contexts()[0]?.pages()[0];
    if (page)
      console.log((await page.locator('body').innerText()).slice(-4500));
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
