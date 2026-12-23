// Smoke test for compose.production.yml with a throwaway project and a
// fixture notes volume (never real data). Requires Docker and built images:
//   node scripts/verify/verify-docker-production.mjs [--keep]
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const project = 'blog-docker-verify';
const keep = process.argv.includes('--keep');
const work = await mkdtemp(path.join(os.tmpdir(), 'docker-verify-'));
const token = randomBytes(32).toString('base64url');
const notesPort = 34321;
const blogPort = 38080;
const envFile = path.join(work, '.env');
await writeFile(
  envFile,
  [
    `AGENT_WORKER_TOKEN=${token}`,
    'NOTES_ALLOW_FROM=192.0.2.0/24',
    `NOTES_PORT=${notesPort}`,
    `BLOG_PORT=${blogPort}`,
    `BACKUP_DIR=${path.join(work, 'backups')}`,
    `PUBLICATIONS_DIR=${process.env.PUBLICATIONS_DIR ?? './workspace/publications/blog'}`,
  ].join('\n')
);
const compose = (...args) =>
  execFileSync(
    'docker',
    [
      'compose',
      '-p',
      project,
      '-f',
      'compose.production.yml',
      '--env-file',
      envFile,
      ...args,
    ],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
const exec = (service, ...cmd) =>
  spawnSync(
    'docker',
    [
      'compose',
      '-p',
      project,
      '-f',
      'compose.production.yml',
      '--env-file',
      envFile,
      'exec',
      '-T',
      service,
      ...cmd,
    ],
    { encoding: 'utf8' }
  );
const volume = `${project}_notes-data`;

try {
  // A fixture workspace: one private note that must stay out of the blog.
  execFileSync('docker', ['volume', 'create', volume], { stdio: 'ignore' });
  execFileSync('docker', [
    'run',
    '--rm',
    '-v',
    `${volume}:/data`,
    'busybox:1.37',
    'sh',
    '-c',
    [
      'mkdir -p /data/workspace/pages',
      "printf -- '---\\nid: docker-private\\ntitle: DOCKER_PRIVATE_MARKER\\nworkspaceId: personal\\npublished: false\\n---\\n\\n私人內容\\n' > /data/workspace/pages/private.mdx",
      'chown -R 1000:1000 /data',
    ].join(' && '),
  ]);
  compose('up', '-d', '--wait', '--wait-timeout', '180');

  // Notes answers on its own loopback; the host is not in NOTES_ALLOW_FROM.
  const inNotes = (route) =>
    JSON.parse(
      exec(
        'notes',
        'node',
        '-e',
        `fetch('http://127.0.0.1:4321${route}').then(async r=>console.log(JSON.stringify({status:r.status,text:await r.text()})))`
      ).stdout
    );
  const pages = inNotes('/api/workspace/pages');
  assert.equal(pages.status, 200);
  assert(
    JSON.parse(pages.text).posts.some(
      (post) => post.title === 'DOCKER_PRIVATE_MARKER'
    ),
    'notes serves the mounted workspace'
  );
  assert.equal(inNotes('/app').status, 200);
  await assert.rejects(
    fetch(`http://127.0.0.1:${notesPort}/api/workspace/pages`),
    'clients outside NOTES_ALLOW_FROM are refused'
  );

  const blog = await fetch(`http://127.0.0.1:${blogPort}/`);
  assert.equal(blog.status, 200, 'blog serves the static site');
  assert.doesNotMatch(await blog.text(), /DOCKER_PRIVATE_MARKER/);

  // Only notes mounts data; the worker has no volume and no notes files.
  const mounts = (service) =>
    JSON.parse(
      execFileSync(
        'docker',
        [
          'inspect',
          '--format',
          '{{json .Mounts}}',
          compose('ps', '-q', service).trim(),
        ],
        { encoding: 'utf8' }
      )
    );
  assert.deepEqual(
    mounts('notes').map((mount) => mount.Destination),
    ['/data']
  );
  assert.deepEqual(mounts('worker'), []);
  assert.deepEqual(mounts('blog'), []);
  assert.notEqual(exec('worker', 'ls', '/data').status, 0);
  assert.notEqual(
    exec(
      'blog',
      'grep',
      '-rl',
      'DOCKER_PRIVATE_MARKER',
      '/usr/share/nginx/html'
    ).status,
    0,
    'the private note is not in the blog image'
  );

  // The worker is not published; notes reaches it with the token only.
  await assert.rejects(fetch('http://127.0.0.1:4400/health'));
  const call = (auth) =>
    exec(
      'notes',
      'node',
      '-e',
      `fetch('http://worker:4400/v1/run',{method:'POST',headers:{'Content-Type':'application/json',Authorization:${JSON.stringify(auth)}},body:JSON.stringify({turnId:'smoke',name:'inspect_site',args:{path:'/app'}})}).then(async r=>{console.log(JSON.stringify({status:r.status,body:await r.json()}))})`
    );
  const denied = JSON.parse(call('Bearer wrong-token-000000000000').stdout);
  assert.equal(denied.status, 403);
  const seen = JSON.parse(call(`Bearer ${token}`).stdout);
  assert.equal(seen.status, 200, JSON.stringify(seen));
  assert.equal(seen.body.result.error, undefined, JSON.stringify(seen.body));
  assert.match(seen.body.result.url, /^http:\/\/notes:4321\/app/);
  assert.equal(seen.body.result.images.length, 1, 'a real screenshot');
  exec(
    'notes',
    'node',
    '-e',
    `fetch('http://worker:4400/v1/finish',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer ${token}'},body:'{"turnId":"smoke"}'})`
  );

  // The worker cannot reach private networks it was not given.
  const lan = exec(
    'worker',
    'node',
    '-e',
    "fetch('http://192.168.100.1/',{signal:AbortSignal.timeout(3000)}).then(()=>console.log('reached'),()=>console.log('blocked'))"
  );
  console.log(`worker → LAN probe: ${lan.stdout.trim()}`);

  // Backup produces an archive of the data volume.
  compose('--profile', 'backup', 'run', '--rm', 'backup');
  const archives = await readdir(path.join(work, 'backups'));
  assert.equal(archives.length, 1);
  assert.match(archives[0], /^notes-data-\d{8}T\d{6}Z\.tar\.gz$/);

  console.log(
    'verify-docker-production: three healthy services, notes-only data mount, worker token and inspect_site via Playwright, private note absent from blog, backup passed.'
  );
} finally {
  if (!keep) {
    spawnSync(
      'docker',
      [
        'compose',
        '-p',
        project,
        '-f',
        'compose.production.yml',
        '--env-file',
        envFile,
        'down',
        '-v',
      ],
      { stdio: 'ignore' }
    );
    spawnSync('docker', ['volume', 'rm', '-f', volume], { stdio: 'ignore' });
    await rm(work, { recursive: true, force: true });
  }
  await delay(0);
}
