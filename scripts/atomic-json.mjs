// @ts-check
import { randomUUID } from 'node:crypto';
import { mkdir, open, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { ContentError } from './content-errors.mjs';

/**
 * Complete, synced JSON replaces the old file in a single rename.
 *
 * @param {string} file
 * @param {unknown} value
 * @param {{ beforeCommit?: () => unknown, afterCommit?: () => unknown }} [hooks]
 */
export async function atomicJson(
  file,
  value,
  { beforeCommit, afterCommit } = {}
) {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = path.join(
    path.dirname(file),
    `.${path.basename(file)}.${randomUUID()}.tmp`
  );
  let committed = false;
  try {
    const handle = await open(temp, 'wx', 0o600);
    try {
      await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await beforeCommit?.();
    await rename(temp, file);
    committed = true;
    await afterCommit?.();
    const directory = await open(path.dirname(file), 'r');
    try {
      await directory.sync();
    } finally {
      await directory.close();
    }
  } catch (cause) {
    if (!committed) throw cause;
    const error = new ContentError(
      `「${path.basename(file)}」已切換為完整新檔，但持久化確認失敗；請先重新讀取核對，不要盲目重送。`,
      503
    );
    error.code = 'ATOMIC_JSON_UNCONFIRMED';
    error.cause = cause;
    throw error;
  } finally {
    await unlink(temp).catch(() => {});
  }
}
