import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { request } from 'node:https';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { devices, webkit } from 'playwright';

// A disposable certificate: no OS trust changes, live server or real notes.
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-https-'))
);
let server, browser;
try {
  await mkdir(path.join(root, 'pages'));
  const config = path.join(root, 'openssl.cnf');
  const cert = path.join(root, 'cert.pem');
  const key = path.join(root, 'key.pem');
  await writeFile(
    config,
    '[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=localhost\n[ext]\nsubjectAltName=DNS:localhost,IP:127.0.0.1\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,digitalSignature,keyEncipherment,keyCertSign\nextendedKeyUsage=serverAuth\n'
  );
  await promisify(execFile)('openssl', [
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-days',
    '1',
    '-config',
    config,
    '-keyout',
    key,
    '-out',
    cert,
  ]);
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
  const origin = `https://127.0.0.1:${port}`;
  let logs = '';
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
        NOTES_TLS_CERT: cert,
        NOTES_TLS_KEY: key,
        NOTES_HTTP_PORT: '0',
        NOTES_HTTPS_ORIGIN: origin,
        NOTES_FINANCE_AUTOSYNC: '0',
      },
      stdio: 'pipe',
      detached: true,
    }
  );
  server.stdout.on('data', (chunk) => {
    logs += chunk;
  });
  server.stderr.on('data', (chunk) => {
    logs += chunk;
  });
  const ca = await readFile(cert);
  const secure = (route, body) =>
    new Promise((resolve, reject) => {
      const req = request(
        `${origin}${route}`,
        {
          ca,
          method: body ? 'POST' : 'GET',
          headers: body
            ? { 'Content-Type': 'application/json', Origin: origin }
            : {},
        },
        (res) => {
          let text = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => {
            text += chunk;
          });
          res.on('end', () =>
            resolve({ status: res.statusCode, headers: res.headers, text })
          );
        }
      );
      req.on('error', reject);
      req.end(body && JSON.stringify(body));
    });
  for (let i = 0; !logs.includes('Notes HTTP redirect:'); i++) {
    if (server.exitCode !== null || i > 160) throw Error(logs);
    await delay(100);
  }
  const redirectPort = /Notes HTTP redirect: port (\d+)/.exec(logs)[1];
  const http = `http://127.0.0.1:${redirectPort}`;
  const app = await secure('/app');
  assert.equal(app.status, 200);
  for (const [, file] of app.text.matchAll(
    /(?:src|href)="([^"]+\.(?:js|css))"/g
  ))
    assert.equal((await secure(file)).status, 200);
  const redirect = await fetch(`${http}/app?workspace=blog&path=a%2Fb.mdx`, {
    redirect: 'manual',
    headers: { Host: 'evil.example' },
  });
  assert.equal(redirect.status, 308);
  assert.equal(
    redirect.headers.get('location'),
    `${origin}/app?workspace=blog&path=a%2Fb.mdx`
  );
  const rejected = await fetch(`${http}/api/workspace/page`, {
    method: 'POST',
    body: '{}',
    redirect: 'manual',
  });
  assert.equal(rejected.status, 426);
  assert.equal((await secure('/api/workspace/pages')).status, 200);
  const created = await secure('/api/workspace/page', {
    frontmatter: { title: 'HTTPS fixture', workspaceId: 'blog' },
    markdown: 'Encrypted note fixture.\n',
  });
  assert.equal(created.status, 200, created.text);
  const note = JSON.parse(created.text).post;
  browser = await webkit.launch();
  const context = await browser.newContext({
    ...devices['iPad Pro 11'],
    ignoreHTTPSErrors: true,
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(
    `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
  );
  const text = page
    .locator('[data-slate-string]')
    .filter({ hasText: 'Encrypted note fixture.' });
  await text.waitFor();
  assert.equal(await page.evaluate(() => isSecureContext), true);
  await text.tap();
  await page.keyboard.press('Meta+ArrowRight');
  await page.keyboard.type(' saved');
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith('/api/workspace/save')
  );
  await page.keyboard.press('Meta+s');
  assert((await saved).ok());
  await delay(1000);
  await page.reload();
  await page
    .locator('[data-slate-string]')
    .filter({ hasText: 'Encrypted note fixture. saved' })
    .waitFor();
  await delay(1000);
  assert.deepEqual(errors, []);
  await browser.close();
  browser = null;
  console.log(
    'HTTPS: certificate-verified Node requests, assets/API/save/reload, fixed-origin HTTP redirect, plaintext writes rejected and WebKit iPad secure context passed. Browser certificate validation bypass applies only to the disposable fixture; iPad trust remains manual.'
  );
} finally {
  await browser?.close();
  if (server && server.exitCode === null) {
    const exited = new Promise((resolve) => server.once('exit', resolve));
    server.kill('SIGTERM');
    await Promise.race([exited, delay(5000)]);
    if (server.exitCode === null) {
      process.kill(-server.pid, 'SIGKILL');
      await exited;
    }
  }
  await rm(root, { recursive: true, force: true });
}
