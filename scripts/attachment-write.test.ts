import { spawn } from 'node:child_process';
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { afterEach, expect, test } from 'vitest';
import { writeAttachment } from './attachment-write.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function setup() {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'attachment-write-'))
  );
  roots.push(root);
  return root;
}
const bytes = Buffer.from('complete image bytes 中文🙂');

test('a real read-only directory rejects the write without leaving a published or staging file', async () => {
  const root = await setup();
  await chmod(root, 0o555);
  try {
    await expect(
      writeAttachment(root, root, 'image.png', bytes)
    ).rejects.toMatchObject({ code: 'EACCES' });
    expect(await readdir(root)).toEqual([]);
  } finally {
    await chmod(root, 0o755);
  }
});

test('concurrent same-name writers each publish complete independent bytes without replacing an old file', async () => {
  const root = await setup();
  const directory = path.join(root, 'page');
  await mkdir(directory);
  await writeFile(path.join(directory, 'image.png'), 'original');
  const contents = Array.from({ length: 12 }, (_, i) =>
    Buffer.from(`complete-${i}`)
  );
  const names = await Promise.all(
    contents.map((value) =>
      writeAttachment(root, directory, 'image.png', value)
    )
  );
  expect(new Set(names).size).toBe(contents.length);
  expect(await readFile(path.join(directory, 'image.png'), 'utf8')).toBe(
    'original'
  );
  for (const [i, name] of names.entries())
    expect(await readFile(path.join(directory, name))).toEqual(contents[i]);
  expect(
    (await readdir(directory)).filter((name) => name.startsWith('.'))
  ).toEqual([]);
});

test('a failed preparation removes staging bytes and publishes no target', async () => {
  const root = await setup();
  await expect(
    writeAttachment(root, root, 'image.png', bytes, {
      beforePublish: async () => {
        throw new Error('Injected disk preparation failure');
      },
    })
  ).rejects.toThrow('preparation failure');
  expect(await readdir(root)).toEqual([]);
});

test('failed acknowledgement preserves the complete published bytes with an explicit uncertain-result error', async () => {
  const root = await setup();
  await expect(
    writeAttachment(root, root, 'image.png', bytes, {
      afterPublish: async () => {
        throw new Error('Injected directory confirmation failure');
      },
    })
  ).rejects.toMatchObject({
    status: 503,
    message: expect.stringContaining('image.png'),
  });
  expect(await readFile(path.join(root, 'image.png'))).toEqual(bytes);
  expect(await readdir(root)).toEqual(['image.png']);
});

test('content-addressed reuse verifies exact existing bytes and rejects corruption and symlinks', async () => {
  const root = await setup();
  const options = { deduplicate: true };
  const names = await Promise.all(
    Array.from({ length: 8 }, () =>
      writeAttachment(root, root, 'hash.webp', bytes, options)
    )
  );
  expect(new Set(names)).toEqual(new Set(['hash.webp']));
  await writeFile(path.join(root, 'hash.webp'), 'corrupt');
  await expect(
    writeAttachment(root, root, 'hash.webp', bytes, options)
  ).rejects.toMatchObject({ status: 409 });
  expect(await readFile(path.join(root, 'hash.webp'), 'utf8')).toBe('corrupt');
  await symlink(path.join(root, 'hash.webp'), path.join(root, 'link.webp'));
  await expect(
    writeAttachment(root, root, 'link.webp', bytes, options)
  ).rejects.toMatchObject({ status: 409 });
});

test('existing directory symlinks are rejected before creating anything outside the source root', async () => {
  const root = await setup();
  const outside = await setup();
  await symlink(outside, path.join(root, 'linked'));
  await expect(
    writeAttachment(root, path.join(root, 'linked/new'), 'image.png', bytes)
  ).rejects.toThrow('directory');
  expect(await readdir(outside)).toEqual([]);
  await expect(writeAttachment(root, root, '../escape', bytes)).rejects.toThrow(
    'path'
  );
  await expect(writeAttachment(root, root, '.hidden', bytes)).rejects.toThrow(
    'path'
  );
});

for (const phase of ['beforePublish', 'afterPublish']) {
  test(`actual SIGKILL ${phase} leaves no partially published attachment and restart never replaces existing bytes`, async () => {
    const root = await setup();
    const marker = path.join(root, 'ready');
    const moduleUrl = new URL('./attachment-write.mjs', import.meta.url).href;
    const script = `
      import { writeAttachment } from ${JSON.stringify(moduleUrl)};
      import { writeFile } from 'node:fs/promises';
      const [root, phase, marker] = process.argv.slice(1);
      await writeAttachment(root, root, 'image.png', Buffer.alloc(1024 * 1024, 37), {
        [phase]: async () => {
          await writeFile(marker, 'ready');
          await new Promise(() => setInterval(() => {}, 1000));
        }
      });`;
    const child = spawn(
      'rtk',
      [
        'proxy',
        process.execPath,
        '--input-type=module',
        '-e',
        script,
        root,
        phase,
        marker,
      ],
      { detached: true, stdio: ['ignore', 'pipe', 'pipe'] }
    );
    if (!child.pid) throw new Error('Could not start writer');
    const writerPid = child.pid;
    let errors = '';
    child.stderr.on('data', (chunk) => {
      errors += chunk;
    });
    const exited = new Promise((resolve) => child.once('exit', resolve));
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          await readFile(marker);
          break;
        } catch {}
        if (attempt > 100 || child.exitCode !== null)
          throw new Error(
            errors || 'Writer never reached publication boundary'
          );
        await delay(25);
      }
      const target = path.join(root, 'image.png');
      if (phase === 'beforePublish')
        await expect(readFile(target)).rejects.toMatchObject({
          code: 'ENOENT',
        });
      else
        expect(await readFile(target)).toEqual(Buffer.alloc(1024 * 1024, 37));
      process.kill(-writerPid, 'SIGKILL');
      await exited;
      const next = await writeAttachment(root, root, 'image.png', bytes);
      expect(next).toBe(
        phase === 'beforePublish' ? 'image.png' : 'image-2.png'
      );
      expect(await readFile(path.join(root, next))).toEqual(bytes);
      if (phase === 'afterPublish')
        expect(await readFile(target)).toEqual(Buffer.alloc(1024 * 1024, 37));
    } finally {
      if (child.exitCode === null && child.signalCode === null) {
        process.kill(-writerPid, 'SIGKILL');
        await exited;
      }
    }
  });
}
