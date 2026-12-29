import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const root = await mkdtemp(path.join(os.tmpdir(), 'notes-images-'));
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect width="800" height="400" fill="teal"/></svg>';
const file = 'nested/圖片筆記.mdx';
let server, browser;
try {
  await mkdir(path.join(root, 'pages/nested/assets'), { recursive: true });
  await writeFile(path.join(root, 'pages/nested/assets/圖片.svg'), svg);
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  server = spawn(
    process.execPath,
    ['--import', 'tsx', 'scripts/notes-server.ts'],
    {
      env: {
        ...process.env,
        WORKSPACE_DIR: root,
        PUBLICATION_DIR: path.join(root, 'publications'),
        NOTES_PORT: String(port),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  let logs = '';
  server.stdout.on('data', (chunk) => {
    logs = (logs + chunk).slice(-6000);
  });
  server.stderr.on('data', (chunk) => {
    logs = (logs + chunk).slice(-6000);
  });
  for (let attempt = 0; ; attempt++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {
      /* start */
    }
    if (attempt > 160 || server.exitCode !== null) throw new Error(logs);
    await delay(150);
  }
  const initial = await fetch(`${origin}/api/workspace/page`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      path: file,
      frontmatter: { title: 'Native images', workspaceId: 'blog' },
      markdown:
        'Before image.\n\n![原始替代文字](assets/%E5%9C%96%E7%89%87.svg "Original title")\n\nAfter image.\n',
    }),
  });
  assert(initial.ok, await initial.clone().text());
  const original = (await initial.json()).post;
  const read = async () =>
    (
      await (
        await fetch(
          `${origin}/api/workspace/page?path=${encodeURIComponent(file)}`
        )
      ).json()
    ).post;
  browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${origin}/app?path=${encodeURIComponent(file)}`);
  const image = page.locator('[data-knowledge="image"]').first();
  await image.locator('.cms-image-open img').waitFor();
  await page.waitForFunction(
    () => document.querySelector('.cms-image-open img')?.naturalWidth === 800
  );
  await delay(1200);
  assert.equal(
    (await read()).revision,
    original.revision,
    'Loading native images must not rewrite source'
  );
  assert.equal(
    await image.locator('textarea').count(),
    0,
    'Native image is not a raw-source textarea'
  );
  const saved = async (predicate) => {
    for (let attempt = 0; attempt < 100; attempt++) {
      const note = await read();
      if (predicate(note.markdown)) return note;
      await delay(100);
    }
    throw new Error(
      `Image change did not save: ${(await read()).markdown}; ${await page.locator('.cms-error').allTextContents()}`
    );
  };
  const options = async () => {
    await image.hover();
    await image.getByRole('button', { name: '圖片設定', exact: true }).click();
    await page.getByRole('dialog', { name: '圖片設定', exact: true }).waitFor();
    const source = page
      .getByRole('dialog', { name: '圖片設定', exact: true })
      .locator('.cms-image-source-settings');
    if ((await source.getAttribute('open')) === null)
      await source.locator('summary').click();
  };
  await options();
  await page
    .getByLabel('圖片替代文字', { exact: true })
    .fill('Updated accessible image');
  await page.getByRole('button', { name: '套用圖片設定', exact: true }).click();
  await saved(
    (markdown) =>
      markdown.includes('![Updated accessible image]') &&
      markdown.includes('Original title')
  );
  await image.hover();
  await image.getByRole('button', { name: '圖片說明', exact: true }).click();
  const caption = image.getByLabel('圖片說明文字', { exact: true });
  await caption.focus();
  const ime = await page.context().newCDPSession(page);
  await ime.send('Input.imeSetComposition', {
    text: 'ㄓㄨˋ',
    selectionStart: 4,
    selectionEnd: 4,
  });
  assert.equal(await caption.inputValue(), 'ㄓㄨˋ');
  await ime.send('Input.insertText', { text: '註解' });
  assert.equal(await caption.inputValue(), '註解');
  await caption.press('End');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate(() => navigator.clipboard.writeText('與貼上內容'));
  await caption.press('ControlOrMeta+V');
  assert.equal(await caption.inputValue(), '註解與貼上內容');
  await saved((markdown) => markdown.includes('註解與貼上內容'));
  await caption.fill('圖說 [來源照片](https://example.com/photo.jpg)');
  assert.equal(
    await image
      .getByRole('link', { name: '來源照片', exact: true })
      .getAttribute('href'),
    'https://example.com/photo.jpg'
  );
  const linked = await saved((markdown) =>
    markdown.includes('[來源照片](https://example.com/photo.jpg)')
  );
  const linkPreview = await browser.newPage();
  await linkPreview.goto(`${origin}${linked.previewUrl}`);
  assert.equal(
    await linkPreview
      .getByRole('link', { name: '來源照片', exact: true })
      .getAttribute('href'),
    'https://example.com/photo.jpg'
  );
  await linkPreview.close();
  await options();
  await page.getByLabel('圖片來源名稱', { exact: true }).fill('wejn.org');
  await page
    .getByLabel('圖片來源網址', { exact: true })
    .fill('https://wejn.org/assets/2022-switch/hwfly.jpg');
  await page.getByRole('button', { name: '套用圖片設定', exact: true }).click();
  await saved((markdown) => markdown.includes('credit="wejn.org"'));
  await image.getByRole('button', { name: '編輯圖片說明' }).click();
  await caption.fill('HWFLY 改機晶片組。圖片來源：wejn.org');
  await caption.press('Tab');
  assert.equal(
    await image
      .locator('figcaption')
      .getByRole('link', { name: 'wejn.org' })
      .getAttribute('href'),
    'https://wejn.org/assets/2022-switch/hwfly.jpg'
  );
  assert.equal(
    (await image.locator('figcaption').innerText()).match(/圖片來源：/g)
      ?.length,
    1
  );
  const sourceNote = await saved((markdown) =>
    markdown.includes('caption="HWFLY 改機晶片組。圖片來源：wejn.org"')
  );
  const sourcePreview = await browser.newPage();
  await sourcePreview.goto(`${origin}${sourceNote.previewUrl}`);
  assert.equal(
    await sourcePreview
      .locator('figure figcaption')
      .getByRole('link', { name: 'wejn.org' })
      .getAttribute('href'),
    'https://wejn.org/assets/2022-switch/hwfly.jpg'
  );
  assert.equal(
    (await sourcePreview.locator('figure figcaption').innerText()).match(
      /圖片來源：/g
    )?.length,
    1
  );
  await sourcePreview.close();
  await image.getByRole('button', { name: '編輯圖片說明' }).click();
  const copiedText = await caption.evaluate((element) => {
    const start = element.value.indexOf('圖片來源：');
    element.focus();
    element.setSelectionRange(start, element.value.length);
    return element.value.slice(element.selectionStart, element.selectionEnd);
  });
  assert.equal(copiedText, '圖片來源：wejn.org');
  await caption.press('ControlOrMeta+C');
  await page.getByRole('button', { name: '批注', exact: true }).click();
  await page.getByRole('button', { name: '＋ 新增整頁備忘' }).click();
  const thought = page.getByLabel('批注想法', { exact: true });
  await thought.press('ControlOrMeta+V');
  assert.equal(
    await thought.inputValue(),
    '圖片來源：[wejn.org](https://wejn.org/assets/2022-switch/hwfly.jpg)'
  );
  // On a slow runner a re-render can put the old text back after fill('').
  for (let i = 0; ; i++) {
    await thought.fill('');
    const cleared = await thought.evaluate(
      (element) =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => resolve(element.value === ''))
          )
        )
    );
    if (cleared) break;
    assert(i < 10, 'the thought box stays empty');
  }
  await thought.evaluate((element) => {
    const data = new DataTransfer();
    data.setData('text/plain', '圖片來源：wejn.org');
    element.dispatchEvent(
      new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: data,
      })
    );
  });
  assert.equal(
    await thought.inputValue(),
    '圖片來源：[wejn.org](https://wejn.org/assets/2022-switch/hwfly.jpg)'
  );
  await page
    .context()
    .route('https://wejn.org/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: 'ok' })
    );
  const popupPromise = page.waitForEvent('popup');
  await page
    .getByLabel('批注連結預覽')
    .getByRole('link', { name: 'wejn.org' })
    .click();
  const popup = await popupPromise;
  await popup.waitForURL('https://wejn.org/**');
  await popup.close();
  await page.getByRole('button', { name: '儲存批注', exact: true }).click();
  for (let attempt = 0; attempt < 100; attempt++) {
    if (
      (await read()).frontmatter.annotations?.[0]?.text ===
      '圖片來源：[wejn.org](https://wejn.org/assets/2022-switch/hwfly.jpg)'
    )
      break;
    if (attempt === 99) throw new Error('Linked annotation did not save');
    await delay(100);
  }
  assert.equal(
    await page
      .getByRole('article', { name: '整頁備忘' })
      .getByRole('link', { name: 'wejn.org' })
      .getAttribute('href'),
    'https://wejn.org/assets/2022-switch/hwfly.jpg'
  );
  await page.getByRole('button', { name: '關閉批注', exact: true }).click();
  await image.getByRole('button', { name: '編輯圖片說明' }).click();
  await image.getByLabel('圖片說明文字', { exact: true }).fill('說明 "A" & B');
  await saved(
    (markdown) =>
      markdown.includes('<NoteImage') && markdown.includes('caption=')
  );
  const handle = image.getByRole('slider', {
    name: '右側調整圖片寬度',
    exact: true,
  });
  await image.hover();
  const before = await image.locator('figure').boundingBox();
  const bounds = await handle.boundingBox();
  await page.mouse.move(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2
  );
  await page.mouse.down();
  await page.mouse.move(
    bounds.x + bounds.width / 2 - before.width / 8,
    bounds.y + bounds.height / 2,
    { steps: 6 }
  );
  await page.mouse.up();
  const resized = await saved((markdown) => /width="7[45]"/.test(markdown));
  const after = await image.locator('figure').boundingBox();
  assert(
    after.width < before.width * 0.8 && after.width > before.width * 0.7,
    'Pointer resize keeps aspect and percentage'
  );
  assert(
    !resized.markdown.includes('/api/workspace/'),
    'Browser attachment URL must never be persisted'
  );
  await page.locator('.cms-block-tools > summary').click();
  await page.getByRole('button', { name: '撤銷', exact: true }).click();
  await saved((markdown) => !markdown.includes('width='));
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await saved((markdown) => /width="7[45]"/.test(markdown));
  // The phone ＋ panel offers images too, not only "/圖片".
  const panelPicker = page.waitForEvent('filechooser');
  await page
    .locator('.cms-block-tools')
    .getByRole('button', { name: '圖片', exact: true })
    .click();
  await panelPicker;
  // The page confirms its save before the reload; otherwise it rightly asks
  // to retry the unconfirmed save, and later edits wait for that.
  await page.getByText('筆記已儲存', { exact: true }).first().waitFor();
  await page.reload();
  await image.locator('.cms-image-open img').waitFor();
  assert(
    (
      await image.locator('figcaption .cms-image-caption-preview').innerText()
    ).startsWith('說明 "A" & B')
  );
  const reloaded = await image.locator('figure').boundingBox();
  assert(Math.abs(reloaded.width - after.width) < 2, 'Resize survives reload');
  const preview = await browser.newPage();
  const previewUrl = (await read()).previewUrl;
  assert.equal((await preview.goto(`${origin}${previewUrl}`)).status(), 200);
  await preview.waitForFunction(() =>
    document
      .querySelector('figure figcaption')
      ?.textContent?.includes('說明 "A" & B')
  );
  assert.equal(
    await preview.locator('figure img').getAttribute('alt'),
    'Updated accessible image'
  );
  await preview.close();

  // A bad reference is actionable; replacement stays in visual mode and uses the note's attachment folder.
  await options();
  await page.getByLabel('圖片網址', { exact: true }).fill('assets/missing.svg');
  await page.getByRole('button', { name: '套用圖片設定', exact: true }).click();
  await image.getByText('圖片無法載入', { exact: true }).waitFor();
  const chooser = page.waitForEvent('filechooser');
  await image.getByRole('button', { name: '上傳圖片', exact: true }).click();
  await (await chooser).setFiles({
    name: '替換 圖.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(svg.replace('teal', 'purple')),
  });
  const replaced = await saved(
    (markdown) =>
      markdown.includes('替換-圖.svg') && !markdown.includes('missing.svg')
  );
  assert(await page.locator('.cms-editor.visible').isVisible());
  assert(
    (
      await readFile(
        path.join(root, 'pages/nested/圖片筆記/替換-圖.svg'),
        'utf8'
      )
    ).includes('purple')
  );
  assert(replaced.markdown.includes('caption='));

  // Paste and file drop go through the shared private uploader, with no source-mode switch.
  const pasteAt = page
    .locator('[data-element-type="paragraph"]')
    .filter({ hasText: 'After image.' })
    .first();
  await pasteAt.click();
  await pasteAt.evaluate((element, text) => {
    const data = new DataTransfer();
    data.items.add(new File([text], 'pasted.svg', { type: 'image/svg+xml' }));
    element.dispatchEvent(
      new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: data,
      })
    );
  }, svg);
  await saved((markdown) => markdown.includes('pasted.svg'));
  await page.waitForFunction(
    () => document.querySelectorAll('[data-knowledge="image"]').length === 2
  );
  const dropAt = page
    .locator('[data-element-type="paragraph"]')
    .filter({ hasText: 'Before image.' })
    .first();
  await dropAt.evaluate((element, text) => {
    const data = new DataTransfer();
    data.items.add(new File([text], 'dropped.svg', { type: 'image/svg+xml' }));
    element.dispatchEvent(
      new DragEvent('drop', {
        bubbles: true,
        cancelable: true,
        dataTransfer: data,
      })
    );
  }, svg);
  const dropped = await saved((markdown) => markdown.includes('dropped.svg'));
  assert(
    dropped.markdown.indexOf('dropped.svg') <
      dropped.markdown.indexOf('<NoteImage'),
    'Drop inserts at target block'
  );
  assert(await page.locator('.cms-editor.visible').isVisible());
  await page.waitForFunction(
    () => document.querySelectorAll('[data-knowledge="image"]').length === 3
  );
  // /image creates an inline upload block instead of switching to source mode.
  await pasteAt.click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  // Yoopta moves the caret into the new block after Enter, asynchronously.
  await page.waitForFunction(() => {
    const node = window.getSelection()?.anchorNode;
    const element = node instanceof Element ? node : node?.parentElement;
    return !element
      ?.closest('[data-yoopta-block-id]')
      ?.textContent?.replace(/\uFEFF/g, '');
  });
  await page.keyboard.type('/image');
  await page.locator('.cms-slash-menu').waitFor();
  await page
    .locator('.cms-slash-list button')
    .filter({ hasText: '上傳或顯示圖片' })
    .click();
  const placeholder = page
    .locator('[data-knowledge="image"]')
    .filter({ hasText: '新增圖片' });
  await placeholder.waitFor();
  const newChooser = page.waitForEvent('filechooser');
  // An empty image takes several files (they become a carousel); one is
  // still a plain image.
  await placeholder
    .getByRole('button', { name: '上傳圖片（可多選）', exact: true })
    .click();
  await (await newChooser).setFiles({
    name: 'slash.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(svg),
  });
  await saved(
    (markdown) => markdown.includes('slash.svg') && !markdown.includes('/image')
  );
  assert(await page.locator('.cms-editor.visible').isVisible());
  await page.waitForFunction(
    () => document.querySelectorAll('.cms-image-open img').length === 4
  );
  await page.setViewportSize({ width: 390, height: 844 });
  for (const img of await page.locator('.cms-image-open img').all()) {
    await img.scrollIntoViewIfNeeded();
    const box = await img.boundingBox();
    // Within the editor's text column (its side padding), never the viewport edge.
    const column = await img.evaluate(
      (element) =>
        element.closest('.yoopta-slate')?.getBoundingClientRect().width ?? 0
    );
    assert(
      box.width <= column + 0.5 && box.x > 0 && box.x + box.width < 390,
      'Mobile image fits'
    );
    assert(
      Math.abs(box.width / box.height - 2) < 0.02,
      'Mobile image keeps aspect ratio'
    );
  }
  await page.locator('.cms-image-open').first().click();
  await page.locator('.cms-image-viewer[open]').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.cms-image-viewer[open]').count(), 0);
  // Existing static image columns keep wrappers and update the correct child.
  const galleryPath = 'nested/gallery.mdx';
  const gallerySource =
    '<div className="grid md:grid-cols-2 gap-6"><div>\n\n**First label**\n\n![first](assets/圖片.svg "preserve")\n\n</div><div>\n\n**Second label**\n\n![second](assets/圖片.svg)\n\n</div></div>\n';
  const galleryResponse = await fetch(`${origin}/api/workspace/page`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      path: galleryPath,
      frontmatter: { title: 'Image columns', workspaceId: 'blog' },
      markdown: gallerySource,
    }),
  });
  assert(galleryResponse.ok);
  const galleryOriginal = (await galleryResponse.json()).post;
  const readGallery = async () =>
    (
      await (
        await fetch(
          `${origin}/api/workspace/page?path=${encodeURIComponent(galleryPath)}`
        )
      ).json()
    ).post;
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${origin}/app?path=${encodeURIComponent(galleryPath)}`);
  await page.locator('.cms-image-gallery').waitFor();
  const secondImage = page.locator('[data-knowledge="image"]').nth(1);
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('.cms-image-open img')].length === 2 &&
      [...document.querySelectorAll('.cms-image-open img')].every(
        (img) => img.naturalWidth === 800
      )
  );
  await delay(1100);
  assert.equal((await readGallery()).revision, galleryOriginal.revision);
  await secondImage.hover();
  await secondImage
    .getByRole('button', { name: '圖片說明', exact: true })
    .click();
  await secondImage
    .getByLabel('圖片說明文字', { exact: true })
    .fill('Second only');
  for (let attempt = 0; ; attempt++) {
    if ((await readGallery()).markdown.includes('caption="Second only"')) break;
    if (attempt > 80) throw new Error('Gallery image change did not save');
    await delay(100);
  }
  const galleryChanged = (await readGallery()).markdown;
  assert(
    galleryChanged.includes('![first](assets/圖片.svg "preserve")'),
    'First image remains byte-for-byte original'
  );
  assert(
    galleryChanged.includes('**First label**') &&
      galleryChanged.includes('**Second label**'),
    'Column labels survive'
  );
  await page.getByText('筆記已儲存', { exact: true }).first().waitFor();
  await page.reload();
  await page.locator('.cms-image-gallery').waitFor();
  assert(
    (
      await page
        .locator('[data-knowledge="image"]')
        .nth(1)
        .locator('figcaption .cms-image-caption-preview')
        .innerText()
    ).startsWith('Second only')
  );
  await page.setViewportSize({ width: 390, height: 844 });
  // The resize reflows the gallery after this call returns: wait for it.
  await page
    .waitForFunction(
      () => {
        const [first, second] = [
          ...document.querySelectorAll('.cms-image-cell'),
        ].map((cell) => cell.getBoundingClientRect());
        return Boolean(first && second) && second.top >= first.bottom;
      },
      undefined,
      { timeout: 5000 }
    )
    .catch(() => {
      throw new Error('Image columns stack on mobile');
    });
  const componentSource =
    '<ImageGrid columns={2}>\n\n<ImageGridItem title="First label">\n\n![first](assets/圖片.svg "preserve")\n\n</ImageGridItem>\n\n<ImageGridItem title="Second label">\n\n![second](assets/圖片.svg)\n\n</ImageGridItem>\n\n</ImageGrid>\n';
  // The page confirms its own last save before the note is changed behind
  // its back and reloaded; otherwise it rightly asks to retry that save
  // first, and later edits wait.
  await page.getByText('筆記已儲存', { exact: true }).first().waitFor();
  const currentGallery = await readGallery();
  const updateComponent = await fetch(`${origin}/api/workspace/page`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      path: galleryPath,
      revision: currentGallery.revision,
      frontmatter: currentGallery.frontmatter,
      markdown: componentSource,
    }),
  });
  assert(updateComponent.ok);
  const componentOriginal = (await updateComponent.json()).post;
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.reload();
  await page.locator('.cms-image-gallery').waitFor();
  await delay(1100);
  assert.equal(
    (await readGallery()).revision,
    componentOriginal.revision,
    'ImageGrid load does not rewrite MDX'
  );
  const gridCells = page.locator('.cms-image-cell');
  assert(
    Math.abs(
      (await gridCells.nth(0).boundingBox()).y -
        (await gridCells.nth(1).boundingBox()).y
    ) < 2
  );
  await gridCells.nth(1).hover();
  await gridCells
    .nth(1)
    .getByRole('button', { name: '圖片說明', exact: true })
    .click();
  await gridCells
    .nth(1)
    .getByLabel('圖片說明文字', { exact: true })
    .fill('Component caption');
  for (let i = 0; ; i++) {
    if ((await readGallery()).markdown.includes('caption="Component caption"'))
      break;
    if (i > 80) throw new Error('Component caption did not save');
    await delay(100);
  }
  const componentEdited = (await readGallery()).markdown;
  assert(componentEdited.includes('<ImageGrid columns={2}>'));
  assert(componentEdited.includes('![first](assets/圖片.svg "preserve")'));
  assert(componentEdited.includes('title="Second label"'));
  const previewGrid = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  await previewGrid.goto(
    `${origin}/preview?page=${encodeURIComponent(componentOriginal.id)}`
  );
  await previewGrid.locator('.note-image-grid').waitFor();
  assert.equal(
    await previewGrid
      .locator('.note-image-cell-title')
      .allTextContents()
      .then((items) => items.join('|')),
    'First label|Second label'
  );
  assert.equal(await previewGrid.locator('.note-image-grid img').count(), 2);
  await previewGrid.setViewportSize({ width: 390, height: 844 });
  const publicCells = previewGrid.locator('.note-image-cell');
  const firstPublic = await publicCells.nth(0).boundingBox(),
    secondPublic = await publicCells.nth(1).boundingBox();
  assert(secondPublic.y >= firstPublic.y + firstPublic.height);
  await page.setViewportSize({ width: 390, height: 844 });
  // The grid restacks after the resize settles, not on the same frame.
  await assert.doesNotReject(
    (async () => {
      for (let tries = 0; tries < 40; tries += 1) {
        const a = await gridCells.nth(0).boundingBox(),
          b = await gridCells.nth(1).boundingBox();
        if (b.y >= a.y + a.height) return;
        await page.waitForTimeout(50);
      }
      throw new Error('Image grid did not stack at 390px');
    })()
  );
  assert.deepEqual(errors, []);
  console.log(
    'Native images: encoded nested assets, lossless load, alt/caption, pointer resize, undo/redo, reload/private preview, missing-file recovery, replacement, visual paste/drop, /image upload, editable image columns and mobile ratio/zoom OK'
  );
} finally {
  await browser?.close();
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = new Promise((resolve) => server.once('exit', resolve));
    server.kill('SIGTERM');
    await stopped;
  }
  await rm(root, { recursive: true, force: true });
}
