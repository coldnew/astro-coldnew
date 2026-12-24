import sharp from 'sharp';
import { expect, test } from 'vitest';
import {
  publicImage,
  readPixelWatermark,
  watermarkBits,
} from './public-image.mjs';

test('public photo is smaller and carries an invisible source marker', async () => {
  const original = await sharp({
    create: { width: 3200, height: 2400, channels: 3, background: '#537fa3' },
  })
    .jpeg({ quality: 95 })
    .toBuffer();
  const result = await publicImage(original, '.jpg', '/blog/sample/');
  const metadata = await sharp(result.bytes).metadata();
  expect(result.extension).toBe('.webp');
  expect(result.bytes.length).toBeLessThan(original.length);
  expect(metadata.width).toBe(2560);
  expect(metadata.xmp?.toString()).toContain(
    'https://coldnew.github.io/blog/sample/'
  );
  expect(metadata.xmp?.toString()).toContain("coldnew's blog");
  expect(metadata.xmp?.toString()).toContain(
    'https://coldnew.github.io/LICENSE.txt'
  );
  expect(metadata.xmp?.toString()).toContain('including Claude');
  const shared = await sharp(result.bytes)
    .resize({ width: 800 })
    .webp({ quality: 75 })
    .toBuffer();
  expect((await sharp(shared).metadata()).xmp).toBeUndefined();
  expect((await readPixelWatermark(shared))?.slice(0, 40)).toBe(
    watermarkBits('https://coldnew.github.io/blog/sample/')
  );
  expect((await sharp(original).metadata()).width).toBe(3200);
});

test('lossless PNG export and unsupported assets keep their source semantics', async () => {
  const png = await sharp({
    create: { width: 16, height: 16, channels: 4, background: '#ff0000' },
  })
    .png()
    .toBuffer();
  const result = await publicImage(png, '.png', '/blog/a?x=1&y=2');
  expect((await sharp(result.bytes).metadata()).xmp?.toString()).toContain(
    'x=1&amp;y=2'
  );
  expect(await sharp(result.bytes).removeAlpha().raw().toBuffer()).toEqual(
    await sharp(png).removeAlpha().raw().toBuffer()
  );
  expect(await publicImage(png, '.gif', '/blog/a/')).toEqual({
    bytes: png,
    extension: '.gif',
  });
  expect(await publicImage(Buffer.from('legacy'), '.png', '/blog/a/')).toEqual({
    bytes: Buffer.from('legacy'),
    extension: '.png',
  });
});

test('pixel watermark survives lossless WebP while alpha remains intact', async () => {
  const png = await sharp({
    create: { width: 512, height: 512, channels: 4, background: '#42ab7c80' },
  })
    .png()
    .toBuffer();
  const result = await publicImage(png, '.png', '/blog/alpha/');
  expect((await readPixelWatermark(result.bytes))?.slice(0, 40)).toBe(
    watermarkBits('https://coldnew.github.io/blog/alpha/')
  );
  const originalAlpha = await sharp(png)
    .extractChannel('alpha')
    .raw()
    .toBuffer();
  const publicAlpha = await sharp(result.bytes)
    .extractChannel('alpha')
    .raw()
    .toBuffer();
  expect(publicAlpha).toEqual(originalAlpha);
});

test('small JPEG keeps the metadata mark when lossy pixels cannot carry TrustMark', async () => {
  const jpeg = await sharp({
    create: { width: 264, height: 253, channels: 3, background: '#6b7e91' },
  })
    .jpeg()
    .toBuffer();
  const result = await publicImage(jpeg, '.jpg', '/blog/tiny/');
  expect((await sharp(result.bytes).metadata()).xmp?.toString()).toContain(
    '/blog/tiny/'
  );
  expect(await readPixelWatermark(result.bytes)).toBeUndefined();
});

test('animated GIF shrinks only when its frames and timing survive', async () => {
  const pixels = Buffer.alloc(128 * 128 * 3 * 4);
  let seed = 1;
  for (let i = 0; i < pixels.length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    pixels[i] = seed >>> 24;
  }
  const gif = await sharp(pixels, {
    raw: { width: 128, height: 128 * 4, channels: 3, pageHeight: 128 },
  })
    .gif({ delay: [40, 80, 120, 160], loop: 0 })
    .toBuffer();
  const result = await publicImage(gif, '.gif', '/blog/animated/');
  expect(result.extension).toBe('.webp');
  expect(result.bytes.length).toBeLessThan(gif.length);
  const metadata = await sharp(result.bytes, { animated: true }).metadata();
  expect(metadata.pages).toBe(4);
  expect(metadata.delay).toEqual([40, 80, 120, 160]);
  expect(metadata.xmp?.toString()).toContain('/blog/animated/');

  const tiny = await sharp(Buffer.alloc(4 * 8 * 3), {
    raw: { width: 4, height: 8, channels: 3, pageHeight: 4 },
  })
    .gif({ delay: [100, 200] })
    .toBuffer();
  expect(await publicImage(tiny, '.gif', '/blog/animated/')).toEqual({
    bytes: tiny,
    extension: '.gif',
  });
});

test('a cached public image is reused for the same source and article only', async () => {
  const { mkdtemp, readdir, rm } = await import('node:fs/promises');
  const os = await import('node:os');
  const path = await import('node:path');
  const cacheDir = await mkdtemp(path.join(os.tmpdir(), 'public-image-cache-'));
  try {
    const original = await sharp({
      create: { width: 3200, height: 2400, channels: 3, background: '#537fa3' },
    })
      .jpeg({ quality: 95 })
      .toBuffer();
    const first = await publicImage(original, '.jpg', '/blog/one/', {
      cacheDir,
    });
    expect(await readdir(cacheDir)).toHaveLength(1);
    const again = await publicImage(original, '.jpg', '/blog/one/', {
      cacheDir,
    });
    expect(again).toEqual(first);
    // Another article gets its own watermark, so its own cache entry.
    const other = await publicImage(original, '.jpg', '/blog/two/', {
      cacheDir,
    });
    expect(await readdir(cacheDir)).toHaveLength(2);
    expect((await readPixelWatermark(other.bytes))?.slice(0, 40)).toBe(
      watermarkBits('https://coldnew.github.io/blog/two/')
    );
    // Pass-through sources are not cached.
    await publicImage(Buffer.from('legacy'), '.png', '/blog/one/', {
      cacheDir,
    });
    expect(await readdir(cacheDir)).toHaveLength(2);
  } finally {
    await rm(cacheDir, { recursive: true, force: true });
  }
}, 120_000);
