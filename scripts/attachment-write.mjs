// @ts-check
import { randomUUID } from 'node:crypto';
import {
  link,
  lstat,
  mkdir,
  open,
  readFile,
  realpath,
  unlink,
} from 'node:fs/promises';
import path from 'node:path';
import { ContentError } from './content-errors.mjs';

/**
 * Publish complete, new attachment bytes without replacing any existing file.
 *
 * @param {string} root
 * @param {string} directory
 * @param {string} name
 * @param {Uint8Array} bytes
 * @param {{ deduplicate?: boolean, beforePublish?: () => unknown, afterPublish?: (name: string) => unknown }} [options]
 * @returns {Promise<string>}
 */
export async function writeAttachment(
  root,
  directory,
  name,
  bytes,
  { deduplicate = false, beforePublish, afterPublish } = {}
) {
  const relative = path.relative(path.resolve(root), path.resolve(directory));
  if (
    relative === '..' ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative) ||
    path.basename(name) !== name ||
    !name ||
    name.startsWith('.') ||
    name.includes('\0')
  )
    throw new ContentError('Invalid attachment path');
  let targetDirectory = await realpath(root);
  for (const part of relative.split(path.sep).filter(Boolean)) {
    targetDirectory = path.join(targetDirectory, part);
    await mkdir(targetDirectory).catch((error) => {
      if (error.code !== 'EEXIST') throw error;
    });
    const info = await lstat(targetDirectory);
    if (!info.isDirectory() || info.isSymbolicLink())
      throw new ContentError('Invalid attachment directory');
  }
  const temporary = path.join(targetDirectory, `.${randomUUID()}.tmp`);
  let published;
  try {
    const file = await open(temporary, 'wx', 0o600);
    try {
      await file.writeFile(bytes);
      await file.sync();
    } finally {
      await file.close();
    }
    await beforePublish?.();
    const parsed = path.parse(name);
    for (let index = 1; index <= 10000; index++) {
      const candidate =
        index === 1 ? name : `${parsed.name}-${index}${parsed.ext}`;
      const target = path.join(targetDirectory, candidate);
      try {
        // link is an atomic no-replace operation, unlike check-then-rename.
        await link(temporary, target);
        published = candidate;
        break;
      } catch (error) {
        if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'EEXIST')
          throw error;
        if (deduplicate) {
          const info = await lstat(target);
          if (
            !info.isFile() ||
            info.isSymbolicLink() ||
            !(await readFile(target)).equals(bytes)
          )
            throw new ContentError(
              '目標附件已存在不同內容或無法安全核對，未覆蓋；請保留檔案後檢查。',
              409
            );
          published = candidate;
          break;
        }
      }
    }
    if (!published)
      throw new ContentError('Too many attachments with the same name', 409);
    await afterPublish?.(published);
    const folder = await open(targetDirectory, 'r');
    try {
      await folder.sync();
    } finally {
      await folder.close();
    }
    return published;
  } catch (error) {
    if (published)
      throw new ContentError(
        `附件「${published}」可能已完整寫入，但確認失敗；請先檢查檔案，再決定是否重試。`,
        503
      );
    throw error;
  } finally {
    // A killed process can leave only a hidden staging file. It is never a
    // returned URL and must not be mistaken for a completed attachment.
    await unlink(temporary).catch(() => {});
  }
}
