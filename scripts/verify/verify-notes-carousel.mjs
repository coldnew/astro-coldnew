import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { createNotesHarness } from '../lib/notes-harness.mjs';

/**
 * Uploading several images at once inserts one <ImageCarousel>; the preview
 * shows one image at a time with working arrows and dots, and one image can
 * be removed from the carousel. Temporary workspace only.
 */
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-carousel-'))
);
let harness, browser;
try {
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  await writeFile(
    path.join(pages, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  harness = await createNotesHarness({ root });
  const { origin } = harness;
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
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    // Three different PNGs, drawn by the browser itself.
    const pngs = [];
    for (const color of ['#c33', '#3a3', '#33c']) {
      await page.setContent(
        `<div style="width:320px;height:200px;background:${color}"></div>`
      );
      pngs.push(await page.locator('div').screenshot());
    }
    const note = (
      await api('page', {
        frontmatter: { title: `輪播 ${name}`, workspaceId: 'blog' },
        markdown: '開頭\n',
      })
    ).post;
    const disk = async (check) => {
      for (let i = 0; ; i++) {
        const text = (await api(`page?id=${note.id}`)).post.markdown;
        if (check(text)) return text;
        if (i > 150) throw new Error(text);
        await delay(100);
      }
    };
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
    );
    await page
      .locator('[data-slate-string]')
      .filter({ hasText: '開頭' })
      .click();
    await page.locator('input.cms-file-input[accept^="image/*"]').setInputFiles(
      pngs.map((buffer, index) => ({
        name: `photo-${index + 1}.png`,
        mimeType: 'image/png',
        buffer,
      }))
    );
    const block = page.locator('.cms-image-carousel');
    await block.filter({ hasText: '輪播・3 張圖片' }).waitFor();
    assert.equal(await block.locator('.cms-image-block').count(), 3);
    let markdown = await disk((text) => text.includes('</ImageCarousel>'));
    assert.equal((markdown.match(/!\[/g) ?? []).length, 3);
    assert(markdown.indexOf('開頭') < markdown.indexOf('<ImageCarousel>'));

    const stylePicker = block.locator('select[aria-label="圖片排列樣式"]');
    await stylePicker.selectOption('coverflow');
    markdown = await disk((text) =>
      text.includes('<ImageCarousel variant="coverflow">')
    );
    // Let the successful save finish cleaning up its pending draft before
    // reloading; otherwise draft recovery surfaces a stale unconfirmed save.
    await delay(2000);
    await page.reload();
    await block.filter({ hasText: '輪播・3 張圖片' }).waitFor();
    assert.equal(
      await block.locator('select[aria-label="圖片排列樣式"]').inputValue(),
      'coverflow'
    );

    const previewUrl = `${origin}/preview?page=${encodeURIComponent(note.id)}`;
    // The 3D layout is a progressive enhancement over the swipeable strip.
    const coverflowPreview = await browser.newPage({
      viewport: { width: 1000, height: 900 },
    });
    coverflowPreview.on('pageerror', (error) => errors.push(error.message));
    await coverflowPreview.goto(previewUrl);
    const coverflow = coverflowPreview.locator('[data-carousel-ready]');
    await coverflow.waitFor();
    assert.equal(await coverflow.getAttribute('data-variant'), 'coverflow');
    await coverflowPreview.waitForFunction(() =>
      [
        ...document.querySelectorAll(
          '[data-carousel] .note-carousel-track > *'
        ),
      ].some((slide) => slide.style.transform.includes('rotateY'))
    );
    assert.equal(await coverflow.getAttribute('data-index'), '0');
    await coverflow.locator('.note-carousel-track').focus();
    await coverflowPreview.keyboard.press('ArrowRight');
    await coverflowPreview.waitForFunction(
      () => document.querySelector('[data-carousel]')?.dataset.index === '1'
    );
    await coverflowPreview.setViewportSize({ width: 390, height: 844 });
    await coverflowPreview.waitForFunction(
      () => document.documentElement.scrollWidth <= window.innerWidth
    );
    await coverflowPreview.close();

    await block
      .locator('select[aria-label="圖片排列樣式"]')
      .selectOption('thumbnails');
    assert.equal(
      await block.locator('select[aria-label="圖片排列樣式"]').inputValue(),
      'thumbnails'
    );
    assert.equal(await block.getAttribute('data-variant'), 'thumbnails');
    markdown = await disk((text) =>
      text.includes('<ImageCarousel variant="thumbnails">')
    );
    const thumbnailPreview = await browser.newPage({
      viewport: { width: 1000, height: 900 },
    });
    thumbnailPreview.on('pageerror', (error) => errors.push(error.message));
    await thumbnailPreview.goto(previewUrl);
    const thumbnailCarousel = thumbnailPreview.locator('[data-carousel-ready]');
    await thumbnailCarousel.waitFor();
    assert.equal(
      await thumbnailCarousel.getAttribute('data-variant'),
      'thumbnails'
    );
    const thumbnails = thumbnailCarousel.locator(
      '.note-carousel-thumbnails button'
    );
    await thumbnails.first().waitFor();
    assert.equal(await thumbnails.count(), 3);
    await thumbnails.nth(2).click();
    await thumbnailPreview.waitForFunction(
      () => document.querySelector('[data-carousel]')?.dataset.index === '2'
    );
    assert.equal(await thumbnails.nth(2).getAttribute('aria-current'), 'true');
    await thumbnailPreview.setViewportSize({ width: 390, height: 844 });
    await thumbnailPreview.waitForFunction(
      () => document.documentElement.scrollWidth <= window.innerWidth
    );
    await thumbnailPreview.close();

    await block
      .locator('select[aria-label="圖片排列樣式"]')
      .selectOption('basic');
    markdown = await disk(
      (text) =>
        !text.includes('variant="coverflow"') &&
        !text.includes('variant="thumbnails"')
    );
    // The original layout remains the default; arrows, dots and keyboard work.
    const preview = await browser.newPage({
      viewport: { width: 1000, height: 900 },
    });
    preview.on('pageerror', (error) => errors.push(error.message));
    await preview.goto(previewUrl);
    const carousel = preview.locator('[data-carousel-ready]');
    await carousel.waitFor();
    assert.equal(await carousel.getAttribute('data-variant'), 'basic');
    const index = () => carousel.getAttribute('data-index');
    assert.equal(await index(), '0');
    assert(await carousel.getByRole('button', { name: '上一張' }).isDisabled());
    await carousel.getByRole('button', { name: '下一張' }).click();
    await preview.waitForFunction(
      () => document.querySelector('[data-carousel]')?.dataset.index === '1'
    );
    await carousel.getByRole('button', { name: '第 3 張，共 3 張' }).click();
    await preview.waitForFunction(
      () => document.querySelector('[data-carousel]')?.dataset.index === '2'
    );
    assert(await carousel.getByRole('button', { name: '下一張' }).isDisabled());
    // Once the scroll settles exactly one image is in view.
    await preview.waitForFunction(() => {
      const images = [...document.querySelectorAll('[data-carousel] img')];
      return (
        images.filter((image) => {
          const box = image.getBoundingClientRect();
          const track = image
            .closest('.note-carousel-track')
            .getBoundingClientRect();
          return box.left >= track.left - 1 && box.right <= track.right + 1;
        }).length === 1
      );
    });
    await carousel.locator('.note-carousel-track').focus();
    await preview.keyboard.press('ArrowLeft');
    await preview.waitForFunction(
      () => document.querySelector('[data-carousel]')?.dataset.index === '1'
    );
    await preview.setViewportSize({ width: 390, height: 844 });
    await preview.waitForFunction(
      () => document.documentElement.scrollWidth <= window.innerWidth
    );
    await preview.close();

    // Without JS every style degrades to a keyboard-focusable scroll-snap strip.
    const staticContext = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 390, height: 844 },
    });
    const staticPreview = await staticContext.newPage();
    await staticPreview.goto(previewUrl);
    const staticCarousel = staticPreview.locator('.note-carousel');
    const staticTrack = staticCarousel.locator('.note-carousel-track');
    await staticTrack.waitFor();
    assert.equal(
      await staticCarousel.getAttribute('data-carousel-ready'),
      null
    );
    assert(
      await staticTrack.evaluate(
        (track) => track.scrollWidth > track.clientWidth
      )
    );
    await staticTrack.evaluate((track) => {
      track.scrollLeft = track.clientWidth;
    });
    await staticPreview.waitForFunction(
      () =>
        (document.querySelector('.note-carousel-track')?.scrollLeft ?? 0) > 0
    );
    await staticContext.close();

    // Removing one image keeps the carousel with the other two.
    const second = block
      .locator('.cms-image-block')
      .nth(1)
      .locator('img')
      .first();
    await second.click({ button: 'right' });
    await page.getByRole('menuitem', { name: '刪除這張圖片' }).click();
    await block.filter({ hasText: '輪播・2 張圖片' }).waitFor();
    markdown = await disk((text) => (text.match(/!\[/g) ?? []).length === 2);
    assert(markdown.includes('<ImageCarousel>'));
    assert(!markdown.includes('photo-2'));

    // 「/輪播」 picks several images and makes a carousel where it was typed.
    // Caret at the end of 開頭.
    await page
      .locator('[data-slate-string]')
      .filter({ hasText: '開頭' })
      .click();
    await page.evaluate(() => {
      const node = [...document.querySelectorAll('[data-slate-string]')].find(
        (item) => item.textContent === '開頭'
      )?.firstChild;
      if (node) window.getSelection()?.setBaseAndExtent(node, 2, node, 2);
    });
    await delay(200);
    await page.keyboard.press('Enter');
    await delay(200);
    // Listen first: Playwright turns on file-chooser interception
    // asynchronously, and a chooser opened before that never reaches the test.
    const chooserEvent = page.waitForEvent('filechooser');
    await page.keyboard.type('/輪播', { delay: 40 });
    // Enter picks the highlighted item; wait until filtering has highlighted it.
    await page
      .locator('.cms-slash-menu .cms-slash-list .selected')
      .filter({ hasText: '圖片輪播' })
      .waitFor();
    await page.keyboard.press('Enter');
    const chooser = await chooserEvent;
    assert(chooser.isMultiple());
    await chooser.setFiles(
      pngs.slice(0, 2).map((buffer, index) => ({
        name: `slash-${index + 1}.png`,
        mimeType: 'image/png',
        buffer,
      }))
    );
    // Exactly two images default to the side-by-side layout (IMG-SBS01).
    await block.filter({ hasText: '並排・2 張圖片' }).waitFor();
    markdown = await disk(
      (text) => (text.match(/<ImageCarousel[\s>]/g) ?? []).length === 2
    );
    assert(!markdown.includes('/輪播'));
    // It lands right after 開頭, before the first carousel.
    assert(markdown.indexOf('slash-1') < markdown.indexOf('photo-1'));
    assert(markdown.indexOf('開頭') < markdown.indexOf('slash-1'));

    // 「/圖片」 gives an empty image; choosing several files there makes it
    // a carousel instead.
    await page.evaluate(() => {
      const node = [...document.querySelectorAll('[data-slate-string]')].find(
        (item) => item.textContent === '開頭'
      )?.firstChild;
      if (node) window.getSelection()?.setBaseAndExtent(node, 2, node, 2);
    });
    await delay(200);
    await page.keyboard.press('Enter');
    await delay(200);
    await page.keyboard.type('/圖片', { delay: 40 });
    // Enter picks the highlighted item; wait until filtering has highlighted it.
    await page
      .locator('.cms-slash-menu .cms-slash-list .selected')
      .filter({ hasText: '上傳或顯示圖片' })
      .waitFor();
    await page.keyboard.press('Enter');
    const pick = page.getByRole('button', { name: '上傳圖片（可多選）' });
    const [many] = await Promise.all([
      page.waitForEvent('filechooser'),
      pick.click(),
    ]);
    assert(many.isMultiple());
    await many.setFiles(
      pngs.map((buffer, index) => ({
        name: `block-${index + 1}.png`,
        mimeType: 'image/png',
        buffer,
      }))
    );
    await block.filter({ hasText: '輪播・3 張圖片' }).waitFor();
    await pick.waitFor({ state: 'detached' });
    markdown = await disk(
      (text) => (text.match(/<ImageCarousel[\s>]/g) ?? []).length === 3
    );
    assert(markdown.indexOf('開頭') < markdown.indexOf('block-1'));
    assert(markdown.indexOf('block-3') < markdown.indexOf('slash-1'));
    assert(!/!\[[^\]]*\]\(\)/.test(markdown), 'no empty image is left');

    // A photo plus an iPhone .mov: the video is stored as mp4, written as
    // <NoteImage>, and plays in the carousel.
    const clip = path.join(root, 'clip.mov');
    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc=size=640x360:rate=30:duration=1',
      '-c:v',
      'libx264',
      clip,
    ]);
    await page.evaluate(() => {
      const node = [...document.querySelectorAll('[data-slate-string]')].find(
        (item) => item.textContent === '開頭'
      )?.firstChild;
      if (node) window.getSelection()?.setBaseAndExtent(node, 2, node, 2);
    });
    await page
      .locator('input.cms-file-input[accept*="video/*"]')
      .setInputFiles([
        { name: 'still.png', mimeType: 'image/png', buffer: pngs[0] },
        {
          name: 'IMG_0001.MOV',
          mimeType: 'video/quicktime',
          buffer: await readFile(clip),
        },
      ]);
    markdown = await disk((text) =>
      /<NoteImage src="[^"]*img[_ ]0001[^"]*\.mp4"/i.test(text)
    );
    const video = page.locator('.cms-image-carousel video').first();
    await video.waitFor();
    await page.waitForFunction(
      () =>
        (document.querySelector('.cms-image-carousel video')?.readyState ??
          0) >= 1
    );
    // A dropped video goes in as media too, not as a file attachment.
    await page
      .locator('[data-element-type="paragraph"]')
      .first()
      .evaluate(
        (element, base64) => {
          const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
          const data = new DataTransfer();
          data.items.add(
            new File([bytes], 'IMG_0002.MOV', { type: 'video/quicktime' })
          );
          element.dispatchEvent(
            new DragEvent('drop', {
              bubbles: true,
              cancelable: true,
              dataTransfer: data,
            })
          );
        },
        (await readFile(clip)).toString('base64')
      );
    markdown = await disk((text) =>
      /<NoteImage src="[^"]*img[_ ]0002[^"]*\.mp4"/i.test(text)
    );
    assert(!/\[[^\]]*IMG_0002/i.test(markdown), 'not a file attachment');

    // 加圖片 on a single photo: it stays first and the new ones join it as a carousel.
    const single = (
      await api('page', {
        frontmatter: { title: `單張 ${name}`, workspaceId: 'blog' },
        markdown: `前\n\n![first](data:image/png;base64,${pngs[0].toString('base64')})\n\n後\n`,
      })
    ).post;
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(single.path)}`
    );
    await page.getByLabel('加圖片檔案').setInputFiles(
      pngs.slice(1).map((buffer, index) => ({
        name: `more-${index + 1}.png`,
        mimeType: 'image/png',
        buffer,
      }))
    );
    await page
      .locator('.cms-save-status', { hasText: /上傳照片 \d\/2…/ })
      .waitFor()
      .catch(() => {}); // fast local uploads may finish before the text is read
    for (let i = 0; ; i++) {
      const text = (await api(`page?id=${single.id}`)).post.markdown;
      if (/<ImageCarousel/.test(text)) {
        assert.match(
          text,
          /<ImageCarousel[^>]*>\s*!\[first\]\(data:image\/png[\s\S]*more-1[\s\S]*more-2[\s\S]*<\/ImageCarousel>/
        );
        break;
      }
      if (i > 150) throw new Error(text);
      await delay(100);
    }

    assert.deepEqual(errors, []);
    await browser.close();
    browser = undefined;
    console.log(
      `${name}: several uploaded images become one carousel; preview arrows, dots, keys and 390px work; one image can be removed; 「/輪播」 inserts one from the picker; several files in a /圖片 block become a carousel; an iPhone .mov becomes a playable mp4 slide, picked or dropped; 加圖片 on one photo turns it into a carousel.`
    );
  }
} finally {
  await browser?.close();
  await harness?.close();
  await rm(root, { recursive: true, force: true });
}
