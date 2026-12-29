// @ts-check
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Widths the app asks for; anything else gets the original file. */
export const PREVIEW_WIDTHS = new Set([1600]);
const RESIZABLE = /\.(?:jpe?g|png|webp)$/i;
// Files this small are already quick to send.
const SMALL = 300 * 1024;
const CACHE = fileURLToPath(
  new URL('../../.generated/image-previews/', import.meta.url)
);

/**
 * A smaller WebP copy of a workspace photo for the screen; the original file
 * is never changed. Returns null when the original should be sent instead.
 * shortcut: the cache folder is never pruned; delete .generated/image-previews
 * to reclaim space (copies are rebuilt on demand).
 *
 * @param {string} file absolute path of the original
 * @param {number} width
 * @param {string} [cache]
 * @returns {Promise<Buffer | null>}
 */
export async function imagePreview(file, width, cache = CACHE) {
  if (!PREVIEW_WIDTHS.has(width) || !RESIZABLE.test(file)) return null;
  const { size, mtimeMs } = await stat(file);
  if (size < SMALL) return null;
  const key = createHash('sha256')
    .update(`${file}\0${size}\0${mtimeMs}\0${width}`)
    .digest('hex');
  const target = path.join(cache, `${key}.webp`);
  const kept = await readFile(target).catch(() => null);
  if (kept) return kept;
  const sharp = (await import('sharp')).default;
  const buffer = await sharp(file)
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
  if (buffer.length >= size) return null;
  await mkdir(cache, { recursive: true });
  const temporary = `${target}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporary, buffer);
  await rename(temporary, target);
  return buffer;
}
