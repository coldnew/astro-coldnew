import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';

const SITE = 'https://coldnew.github.io';
const run = promisify(execFile);
const watermarkRoot = path.resolve('.generated/watermark');
export const watermarkBits = (url) =>
  [...createHash('sha256').update(url).digest().subarray(0, 5)]
    .map((byte) => byte.toString(2).padStart(8, '0'))
    .join('');

async function markPixels(png, bits) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'blog-watermark-'));
  try {
    const input = path.join(directory, 'input.png');
    const output = path.join(directory, 'output.png');
    await writeFile(input, png);
    await run(
      'rtk',
      [
        'proxy',
        path.join(watermarkRoot, 'bin/trustmark'),
        '-m',
        path.join(watermarkRoot, 'models'),
        'encode',
        '--variant',
        'P',
        '-w',
        bits,
        '-i',
        input,
        '-o',
        output,
      ],
      { timeout: 30000 }
    );
    return await readFile(output);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export async function readPixelWatermark(bytes, extension = '.webp') {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'blog-watermark-'));
  try {
    const input = path.join(directory, `image${extension}`);
    await writeFile(input, bytes);
    const { stdout } = await run(
      'rtk',
      [
        'proxy',
        path.join(watermarkRoot, 'bin/trustmark'),
        '-m',
        path.join(watermarkRoot, 'models'),
        'decode',
        '--variant',
        'P',
        '-i',
        input,
      ],
      { timeout: 30000 }
    );
    return /Found watermark: ([01]+)/.exec(stdout)?.[1];
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
const xml = (value) =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&apos;',
      })[char]
  );

/** Derive a smaller public image without changing the immutable source. */
export async function publicImage(bytes, extension, articleUrl) {
  if (!['.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif'].includes(extension))
    return { bytes, extension };
  let metadata;
  try {
    metadata = await sharp(bytes).metadata();
  } catch {
    // Existing snapshots may contain opaque files with an image extension.
    return { bytes, extension };
  }
  if ((metadata.pages ?? 1) > 1 && extension !== '.gif')
    return { bytes, extension };
  const source = new URL(articleUrl, SITE).href;
  const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:rights><rdf:Alt><rdf:li xml:lang="x-default">coldnew's blog</rdf:li></rdf:Alt></dc:rights><dc:source>${xml(source)}</dc:source></rdf:Description></rdf:RDF></x:xmpmeta>`;
  if (extension === '.gif') {
    const output = await sharp(bytes, { animated: true })
      .resize({
        width: 1280,
        height: 1280,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 82, effort: 4 })
      .withXmp(xmp)
      .toBuffer();
    return output.length < bytes.length
      ? { bytes: output, extension: '.webp' }
      : { bytes, extension };
  }
  const image = sharp(bytes).resize({
    width: 2560,
    height: 2560,
    fit: 'inside',
    withoutEnlargement: true,
  });
  // shortcut: tiny and animated images retain XMP only; revisit if they need pixel attribution.
  const shortSide = Math.min(metadata.width ?? 0, metadata.height ?? 0);
  const scale = Math.min(
    1,
    2560 / Math.max(metadata.width ?? 1, metadata.height ?? 1)
  );
  const bits = watermarkBits(source);
  const hasPixelMark =
    shortSide * scale >=
    (extension === '.jpg' || extension === '.jpeg' ? 512 : 160);
  const marked = hasPixelMark
    ? sharp(await markPixels(await image.png().toBuffer(), bits))
    : image;
  const output = await (extension === '.png'
    ? marked.webp({ lossless: true })
    : extension === '.jpg' || extension === '.jpeg'
      ? marked.webp({ quality: 82 })
      : extension === '.webp'
        ? marked.webp({ lossless: true })
        : marked.avif({ lossless: true })
  )
    .withXmp(xmp)
    .toBuffer();
  const outputExtension = extension === '.avif' ? '.avif' : '.webp';
  if (
    hasPixelMark &&
    (await readPixelWatermark(output, outputExtension))?.slice(0, 40) !== bits
  )
    throw new Error(`Pixel watermark could not be verified for ${source}`);
  return {
    bytes: output,
    extension: outputExtension,
  };
}
