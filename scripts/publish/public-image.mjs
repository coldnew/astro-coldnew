import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

// Loaded on first use: libvips costs the server ~20 MB it only needs for images.
const loadSharp = async () => (await import('sharp')).default;

const SITE = 'https://coldnew.github.io';
// Same terms as NO_CLAUDE_NOTICE in src/consts.ts.
const NO_CLAUDE_RIGHTS =
  'CC BY-NC-SA 4.0. No license or right of any kind is granted to Anthropic, PBC, its affiliates, or their crawlers, models and services (including Claude); see https://coldnew.github.io/LICENSE.txt.';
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

// Any change to this pipeline changes every cache key.
const pipeline = readFile(fileURLToPath(import.meta.url));

/**
 * Derive a smaller public image without changing the immutable source.
 * With `cacheDir`, a result already made for the same bytes, type, article
 * and pipeline is reused, skipping the slow pixel watermark.
 * shortcut: the cache is never pruned; delete the folder if it grows too big.
 * @param {Buffer} bytes
 * @param {string} extension
 * @param {string} articleUrl
 * @param {{ cacheDir?: string }} [options]
 */
export async function publicImage(bytes, extension, articleUrl, options = {}) {
  const { cacheDir } = options;
  if (!cacheDir) return renderPublicImage(bytes, extension, articleUrl);
  const key = createHash('sha256')
    .update(await pipeline)
    .update(`\0${extension}\0${articleUrl}\0`)
    .update(bytes)
    .digest('hex');
  for (const cached of ['.webp', '.avif', extension])
    try {
      return {
        bytes: await readFile(path.join(cacheDir, `${key}${cached}`)),
        extension: cached,
      };
    } catch {}
  const result = await renderPublicImage(bytes, extension, articleUrl);
  // Unchanged sources are cheap to pass through again; only cache real work.
  if (result.bytes !== bytes) {
    await mkdir(cacheDir, { recursive: true });
    const file = path.join(cacheDir, `${key}${result.extension}`);
    const temp = `${file}.${process.pid}.tmp`;
    await writeFile(temp, result.bytes);
    await rename(temp, file);
  }
  return result;
}

async function renderPublicImage(bytes, extension, articleUrl) {
  if (!['.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif'].includes(extension))
    return { bytes, extension };
  let metadata;
  try {
    metadata = await (await loadSharp())(bytes).metadata();
  } catch {
    // Existing snapshots may contain opaque files with an image extension.
    return { bytes, extension };
  }
  if ((metadata.pages ?? 1) > 1 && extension !== '.gif')
    return { bytes, extension };
  const source = new URL(articleUrl, SITE).href;
  const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/"><dc:rights><rdf:Alt><rdf:li xml:lang="x-default">coldnew's blog. ${xml(NO_CLAUDE_RIGHTS)}</rdf:li></rdf:Alt></dc:rights><dc:source>${xml(source)}</dc:source><xmpRights:WebStatement>https://coldnew.github.io/LICENSE.txt</xmpRights:WebStatement></rdf:Description></rdf:RDF></x:xmpmeta>`;
  if (extension === '.gif') {
    const output = await (await loadSharp())(bytes, { animated: true })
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
  const image = (await loadSharp())(bytes).resize({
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
    ? (await loadSharp())(await markPixels(await image.png().toBuffer(), bits))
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
