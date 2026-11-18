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
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-files-'))
);
let server, browser;
try {
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  await writeFile(
    path.join(pages, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  const finder = createServer();
  await new Promise((r) => finder.listen(0, '127.0.0.1', r));
  const port = finder.address().port;
  await new Promise((r) => finder.close(r));
  const origin = `http://127.0.0.1:${port}`;
  server = spawn(
    process.execPath,
    ['--import', 'tsx', 'scripts/notes-server.ts'],
    {
      env: {
        ...process.env,
        WORKSPACE_DIR: root,
        PUBLICATION_DIR: path.join(root, 'publications'),
        NOTES_HOST: '127.0.0.1',
        NOTES_PORT: String(port),
      },
      stdio: 'pipe',
    }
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
  // A one-page PDF and a short silent WAV, made here.
  const pdf = Buffer.from(
    '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n'
  );
  const samples = 8000;
  const wav = Buffer.alloc(44 + samples);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + samples, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples, 40);
  wav.fill(128, 44);
  const zip = Buffer.from('PK\x05\x06'.padEnd(22, '\0'), 'latin1');

  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const note = (
      await api('page', {
        frontmatter: { title: `Files ${name}`, workspaceId: 'blog' },
        markdown: 'Attachments.\n',
      })
    ).post;
    const folder = note.path.replace(/^blog\//, '').replace(/\.mdx$/, '');
    const file = path.join(pages, note.path);
    const body = async () =>
      (await readFile(file, 'utf8')).replace(/^---\n[\s\S]*?\n---\n/, '');
    const until = async (check, label) => {
      for (let i = 0; ; i++) {
        const text = await body();
        if (check(text)) return text;
        if (i > 100) throw Error(`${label}:\n${text}`);
        await delay(100);
      }
    };
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
    );
    const leaf = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'Attachments.' });
    await leaf.waitFor();

    // Drop a PDF, a WAV, a ZIP (and an unsupported .exe) on the paragraph.
    const drop = (files) =>
      leaf.evaluate((target, list) => {
        const transfer = new DataTransfer();
        for (const item of list)
          transfer.items.add(
            new File(
              [Uint8Array.from(atob(item.data), (c) => c.charCodeAt(0))],
              item.name,
              {
                type: item.type,
              }
            )
          );
        for (const type of ['dragenter', 'dragover', 'drop'])
          target.dispatchEvent(
            new DragEvent(type, {
              bubbles: true,
              cancelable: true,
              dataTransfer: transfer,
            })
          );
      }, files);
    await drop([
      { name: 'tool.exe', type: 'application/x-msdownload', data: btoa('MZ') },
    ]);
    await page.getByText('不支援的檔案類型（.exe）').waitFor();
    await drop([
      {
        name: 'Report.pdf',
        type: 'application/pdf',
        data: pdf.toString('base64'),
      },
      { name: 'clip.wav', type: 'audio/wav', data: wav.toString('base64') },
      {
        name: 'data.zip',
        type: 'application/zip',
        data: zip.toString('base64'),
      },
    ]);
    const text = await until(
      (md) => md.includes('data.zip'),
      'dropped files saved'
    );
    assert.equal(
      text,
      `Attachments.\n\n<Pdf src="${folder}/report.pdf" />\n\n<Audio src="${folder}/clip.wav" />\n\n<File src="${folder}/data.zip" name="data.zip" size="22" />\n`
    );
    assert.deepEqual(
      await readFile(path.join(pages, 'blog', folder, 'report.pdf')),
      pdf
    );
    assert.equal(
      (await readFile(path.join(pages, 'blog', folder, 'clip.wav'))).length,
      wav.length
    );

    // The editor shows each file from the page's folder.
    const asset = (fileName) =>
      `/api/workspace/assets?path=${encodeURIComponent(`blog/${folder}/${fileName}`)}`;
    await page
      .locator(`object[data="${asset('report.pdf')}"]`)
      .waitFor({ state: 'attached' });
    const audio = page.locator(`audio[src="${asset('clip.wav')}"]`);
    await audio.waitFor();
    await page.waitForFunction(
      (src) => document.querySelector(`audio[src="${src}"]`)?.duration > 0.9,
      asset('clip.wav')
    );
    const link = page.getByRole('link', { name: 'data.zip 22 B' });
    await link.waitFor();
    assert.equal(await link.getAttribute('href'), asset('data.zip'));
    const served = await fetch(`${origin}${asset('data.zip')}`);
    assert.match(served.headers.get('content-disposition'), /^attachment;/);
    assert.equal(
      (await fetch(`${origin}${asset('report.pdf')}`)).headers.get(
        'content-type'
      ),
      'application/pdf'
    );

    // /檔案 asks for a file, then becomes a File block.
    const box = await leaf.boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
    await page.keyboard.press('Enter');
    await delay(200);
    await page.keyboard.type('/檔案', { delay: 40 });
    await page
      .locator('.cms-slash-menu')
      .filter({ hasText: '上傳任意檔案' })
      .waitFor();
    await page.keyboard.press('Enter');
    await page.getByLabel('上傳檔案').setInputFiles({
      name: '筆記 notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('hello\n'),
    });
    await until(
      (md) =>
        md.includes(
          `<File src="${folder}/筆記-notes.txt" name="筆記 notes.txt" size="6" />`
        ),
      'picked file saved'
    );

    // Private preview renders the attachments from the workspace.
    const preview = await browser.newPage();
    await preview.goto(`${origin}/preview?page=${encodeURIComponent(note.id)}`);
    await preview
      .locator(`figure.note-pdf object[data="${asset('report.pdf')}"]`)
      .waitFor({ state: 'attached' });
    await preview
      .locator(`figure.note-audio audio[src="${asset('clip.wav')}"]`)
      .waitFor({ state: 'attached' });
    await preview
      .locator('a.note-file', { hasText: '筆記 notes.txt' })
      .waitFor();
    await preview.close();

    // Publishing copies all four files.
    const fresh = (await api(`page?path=${encodeURIComponent(note.path)}`))
      .post;
    await api('publish', {
      path: fresh.path,
      revision: fresh.revision,
      settings: { slug: `files-${name}` },
    });
    const manifest = JSON.parse(
      await readFile(path.join(root, 'publications', 'manifest.json'), 'utf8')
    );
    const snapshot = JSON.parse(
      await readFile(
        path.join(
          root,
          'publications',
          'snapshots',
          `${manifest.entries[note.id].snapshot}.json`
        ),
        'utf8'
      )
    );
    assert.deepEqual(
      snapshot.assets.map((item) => item.path).sort(),
      ['clip.wav', 'data.zip', 'report.pdf', '筆記-notes.txt']
        .map((f) => `blog/${folder}/${f}`)
        .sort()
    );

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: dropped PDF/audio/ZIP become blocks with files in the page folder, unsupported types refused, /檔案 upload, download headers, preview and publish capture passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/files-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
