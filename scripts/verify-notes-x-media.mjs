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
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-x-media-'))
);
let server, browser;
try {
  const pages = path.join(root, 'pages');
  await mkdir(pages, { recursive: true });
  const jpeg = (color) =>
    sharp({
      create: { width: 1200, height: 800, channels: 3, background: color },
    })
      .jpeg()
      .toBuffer()
      .then((buffer) => buffer.toString('base64'));
  const photo = await jpeg('#c33');
  const thumb = await jpeg('#333');
  // A real 1-second H.264 clip (scripts/fixtures/x-video.mp4).
  const clip = (await readFile('scripts/fixtures/x-video.mp4')).toString(
    'base64'
  );
  const variants = [
    {
      content_type: 'application/x-mpegURL',
      url: 'https://video.twimg.com/amplify_video/9/pl/list.m3u8?tag=14',
    },
    {
      content_type: 'video/mp4',
      bitrate: 632000,
      url: 'https://video.twimg.com/amplify_video/9/vid/avc1/320x568/low.mp4',
    },
    {
      content_type: 'video/mp4',
      bitrate: 2176000,
      url: 'https://video.twimg.com/amplify_video/9/vid/avc1/720x1280/hd.mp4',
    },
  ];
  const media = [
    { type: 'photo', media_url_https: 'https://pbs.twimg.com/media/P1.jpg' },
    { type: 'photo', media_url_https: 'https://pbs.twimg.com/media/P2.jpg' },
    {
      type: 'video',
      media_url_https: 'https://pbs.twimg.com/amplify_video_thumb/9/img/t.jpg',
      video_info: { aspect_ratio: [9, 16], variants },
    },
  ];
  const bootstrap = path.join(root, 'bootstrap.mjs');
  // Fake X inside the server process: oEmbed, post metadata, images and video.
  await writeFile(
    bootstrap,
    `const original=globalThis.fetch;globalThis.fetch=async(input,options={})=>{const url=new URL(input instanceof Request?input.url:String(input));
if(url.origin==='https://publish.x.com'){const id=new URL(url.searchParams.get('url')).pathname.split('/').at(-1);return new Response(JSON.stringify({author_name:'Media Author',author_url:'https://x.com/media_author',html:'<blockquote class="twitter-tweet"><p>台南牛肉湯 with media</p>— Media <a href="https://x.com/media_author/status/'+id+'">November 3, 2026</a></blockquote>'}));}
if(url.origin==='https://cdn.syndication.twimg.com')return new Response(JSON.stringify({id_str:url.searchParams.get('id'),user:{screen_name:'media_author',profile_image_url_https:''},mediaDetails:${JSON.stringify(media)}}));
if(url.origin==='https://pbs.twimg.com')return new Response(Buffer.from(url.pathname.includes('thumb')?${JSON.stringify(thumb)}:${JSON.stringify(photo)},'base64'),{headers:{'Content-Type':'image/jpeg'}});
if(url.origin==='https://video.twimg.com'){process.send?.({video:url.pathname});return new Response(Buffer.from(${JSON.stringify(clip)},'base64'),{headers:{'Content-Type':'video/mp4'}});}
return original(input,options);};
await import(${JSON.stringify(pathToFileURL(path.resolve('scripts/notes-server.ts')).href)});`
  );
  const finder = createServer();
  await new Promise((r) => finder.listen(0, '127.0.0.1', r));
  const port = finder.address().port;
  await new Promise((r) => finder.close(r));
  const origin = `http://127.0.0.1:${port}`;
  const videoRequests = [];
  server = spawn(process.execPath, ['--import', 'tsx', bootstrap], {
    env: {
      ...process.env,
      WORKSPACE_DIR: root,
      PUBLICATION_DIR: path.join(root, 'publications'),
      NOTES_HOST: '127.0.0.1',
      NOTES_PORT: String(port),
    },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  server.on(
    'message',
    (message) => message.video && videoRequests.push(message.video)
  );
  let logs = '';
  server.stderr.on('data', (c) => (logs += c));
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {}
    if (i > 160) throw Error(logs);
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

  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const note = (
      await api('page', {
        path: `media-${name}.mdx`,
        frontmatter: { title: `Media ${name}`, workspaceId: 'personal' },
        markdown: 'Intro.\n',
      })
    ).post;
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `${origin}/app?workspace=personal&path=${encodeURIComponent(note.path)}`
    );
    // A pasted X address in the /link block becomes a card.
    const intro = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'Intro.' });
    await intro.waitFor();
    const box = await intro.boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await delay(200);
    await page.keyboard.type('/link', { delay: 50 });
    await page.locator('.cms-slash-menu').filter({ hasText: '連結' }).waitFor();
    await page.keyboard.press('Enter');
    await page
      .getByRole('textbox', { name: '連結網址', exact: true })
      .fill(`https://x.com/media_author/status/7${name.length}7`);
    await page.getByRole('button', { name: 'X 貼文卡片', exact: true }).click();
    await page
      .locator('[data-knowledge="x-post"] video.x-post-card-video')
      .waitFor();
    // Only the ≤720p MP4 was downloaded, once.
    assert.deepEqual(videoRequests.splice(0), [
      '/amplify_video/9/vid/avc1/720x1280/hd.mp4',
    ]);

    // The MDX holds local attachment paths only.
    let markdown = '';
    for (let i = 0; ; i++) {
      markdown = (await api(`page?path=${encodeURIComponent(note.path)}`)).post
        .markdown;
      if (markdown.includes('<XPostCard')) break;
      if (i > 80) throw Error(`card not saved:\n${markdown}`);
      await delay(100);
    }
    assert.match(
      markdown,
      /photos="\/blog\/_twitter\/[a-f0-9]{64}\.webp \/blog\/_twitter\/[a-f0-9]{64}\.webp" video="\/blog\/_twitter\/[a-f0-9]{64}\.mp4" poster="\/blog\/_twitter\/[a-f0-9]{64}\.webp" videoAspect="9\/16"/
    );
    assert(
      !/twimg\.com/.test(markdown.replace(/sourceUrl="[^"]*"/, '')),
      markdown
    );
    const videoPath = /video="\/blog\/(_twitter\/[a-f0-9]{64}\.mp4)"/.exec(
      markdown
    )[1];
    assert.deepEqual(
      await readFile(path.join(pages, videoPath)),
      await readFile('scripts/fixtures/x-video.mp4')
    );

    // The card in the note shows photos and the video player with its poster.
    const card = page.locator('[data-knowledge="x-post"]').first();
    await card.locator('.x-post-card-photos img').nth(1).waitFor();
    await page.waitForFunction(() =>
      [
        ...document.querySelectorAll(
          '[data-knowledge="x-post"] .x-post-card-photos img'
        ),
      ].every((img) => img.complete && img.naturalWidth > 0)
    );
    const video = card.locator('video.x-post-card-video');
    assert.equal(await video.getAttribute('controls'), '');
    assert.match(
      await video.getAttribute('poster'),
      /\/api\/workspace\/assets\?path=_twitter/
    );
    // Byte ranges for players that require them.
    const src = await video.getAttribute('src');
    const ranged = await fetch(new URL(src, origin), {
      headers: { Range: 'bytes=0-99' },
    });
    assert.equal(ranged.status, 206);
    assert.equal((await ranged.arrayBuffer()).byteLength, 100);
    if (
      await page.evaluate(() =>
        document
          .createElement('video')
          .canPlayType('video/mp4; codecs="avc1.42E01E"')
      )
    )
      await page.waitForFunction(
        () =>
          document.querySelector('[data-knowledge="x-post"] video')
            ?.readyState >= 1
      );
    await page.setViewportSize({ width: 390, height: 844 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    await card.scrollIntoViewIfNeeded();
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/x-media-${name}-390.png`,
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    await card.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: `agent-screenshots/x-media-${name}-1280.png`,
    });
    // An older card without media gains it in place; the rest stays as written.
    const oldCard = `<XPostCard width="compact" align="center" author="Media Author" handle="@media_author" timestamp="2026-11-03" sourceUrl="https://x.com/media_author/status/8${name.length}8" fetchedAt="2026-11-06T08:20:33.643Z">\n\n台南牛肉湯 **(快速版)**\n\n</XPostCard>\n`;
    const old = (
      await api('page', {
        path: `old-card-${name}.mdx`,
        frontmatter: { title: `Old card ${name}`, workspaceId: 'personal' },
        markdown: oldCard,
      })
    ).post;
    await page.goto(
      `${origin}/app?workspace=personal&path=${encodeURIComponent(old.path)}`
    );
    const oldBlock = page.locator('[data-knowledge="x-post"]').first();
    await oldBlock.getByRole('button', { name: '貼文卡片排版' }).click();
    await page.getByRole('button', { name: /重新擷取圖片與影片/ }).click();
    await page
      .getByRole('status')
      .filter({ hasText: '已加入 2 張圖片、影片' })
      .waitFor();
    let updated = '';
    for (let i = 0; ; i++) {
      updated = (await api(`page?path=${encodeURIComponent(old.path)}`)).post
        .markdown;
      if (updated.includes('video=')) break;
      if (i > 80) throw Error(`media not added:\n${updated}`);
      await delay(100);
    }
    const added =
      /^<XPostCard (photos="[^"]+" video="[^"]+" poster="[^"]+" videoAspect="9\/16") /.exec(
        updated
      );
    assert(added, updated);
    assert.equal(updated.replace(` ${added[1]}`, ''), oldCard);
    await oldBlock.locator('video.x-post-card-video').waitFor();
    videoRequests.splice(0);

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: X photos and ≤720p video downloaded once, local MDX attributes, preview and card render, poster, byte ranges, mobile and re-fetch on an old card passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/x-media-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
