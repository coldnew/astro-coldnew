// @ts-check
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

// Loaded on first use: libvips costs the server ~20 MB it only needs for images.
const loadSharp = async () => (await import('sharp')).default;

import { ContentError } from './content-store.mjs';

const run = promisify(execFile);
const jpeg = async (/** @type {Buffer} */ buffer) =>
  (await loadSharp())(buffer).rotate().jpeg({ quality: 90 }).toBuffer();

/**
 * Prefer libvips when HEVC is available; Apple's decoder is available on Mac.
 *
 * @param {Buffer} buffer
 * @returns {Promise<Buffer>}
 */
export async function heifToJpeg(buffer) {
  try {
    return await jpeg(buffer);
  } catch {
    if (process.platform !== 'darwin')
      throw new ContentError(
        '此伺服器無法轉換 HEIC／HEIF，請改用 JPEG 或 PNG 圖片。',
        415
      );
  }
  const directory = await mkdtemp(path.join(os.tmpdir(), 'notes-heif-'));
  try {
    const input = path.join(directory, 'source.heic');
    const output = path.join(directory, 'preview.jpg');
    await writeFile(input, buffer, { mode: 0o600 });
    await run(
      '/usr/bin/sips',
      ['-s', 'format', 'jpeg', input, '--out', output],
      { timeout: 30000, maxBuffer: 1024 * 1024 }
    );
    // Normalize EXIF orientation and strip metadata from the display copy.
    return await jpeg(await readFile(output));
  } catch {
    throw new ContentError(
      'HEIC／HEIF 圖片無法解碼，請換一個檔案或轉成 JPEG／PNG 後再試。',
      415
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
