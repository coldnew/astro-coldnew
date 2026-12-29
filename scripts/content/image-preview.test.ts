import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, expect, test } from 'vitest';
import { imagePreview } from './image-preview.mjs';

let dir = '';
afterEach(() => rm(dir, { recursive: true, force: true }));

test('large photos get a smaller cached WebP copy and the original stays', async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'preview-'));
  const file = path.join(dir, 'big.png');
  const noise = randomBytes(2400 * 1800 * 3);
  await writeFile(
    file,
    await sharp(noise, { raw: { width: 2400, height: 1800, channels: 3 } })
      .png()
      .toBuffer()
  );
  const before = await stat(file);
  const cache = path.join(dir, 'cache');
  const preview = await imagePreview(file, 1600, cache);
  expect(preview).not.toBeNull();
  const meta = await sharp(preview as Buffer).metadata();
  expect([meta.format, meta.width]).toEqual(['webp', 1600]);
  expect((await stat(file)).size).toBe(before.size);
  expect(await readdir(cache)).toHaveLength(1);
  // A second request reads the cached copy.
  expect(
    (await imagePreview(file, 1600, cache))?.equals(preview as Buffer)
  ).toBe(true);
  // Other widths, videos and small files get the original.
  expect(await imagePreview(file, 999, cache)).toBeNull();
  expect(
    await imagePreview(path.join(dir, 'clip.mp4'), 1600, cache)
  ).toBeNull();
  const small = path.join(dir, 'small.png');
  await writeFile(
    small,
    await sharp({
      create: { width: 10, height: 10, channels: 3, background: '#fff' },
    })
      .png()
      .toBuffer()
  );
  expect(await imagePreview(small, 1600, cache)).toBeNull();
});
