// @ts-check
/** @typedef {{ errcode: number }} SqliteError node:sqlite errors carry the SQLite result code */
import { lstat, mkdir, open } from 'node:fs/promises';
import path from 'node:path';
import { ContentError } from '../content/content-errors.mjs';

/**
 * OS-backed coordination only; source data is never stored in this database.
 *
 * @template T
 * @param {string} root
 * @param {() => T | Promise<T>} operation
 * @param {{ name: string, label: string, codePrefix: string, busyStatus?: number, createRoot?: boolean }} options
 * @returns {Promise<Awaited<T>>}
 */
export async function withWriterLock(
  root,
  operation,
  { name, label, codePrefix, busyStatus = 409, createRoot = true }
) {
  if (
    !name?.startsWith('.') ||
    path.basename(name) !== name ||
    !/^[A-Z_]+$/.test(codePrefix)
  )
    throw new Error('Invalid writer lock configuration');
  const unavailable = (/** @type {unknown} */ cause) => {
    const error = new ContentError(
      `未能取得${label}協調鎖，本次未開始操作；請檢查目錄權限與磁碟空間，再重新讀取目前狀態。${cause instanceof Error ? cause.message : String(cause)}`,
      503
    );
    error.code = `${codePrefix}_LOCK_UNAVAILABLE`;
    error.cause = cause;
    return error;
  };
  const file = path.join(root, name);
  try {
    if (createRoot) await mkdir(root, { recursive: true });
    else if (!(await lstat(root)).isDirectory())
      throw new Error('Coordination root is not a directory');
  } catch (cause) {
    throw unavailable(cause);
  }
  try {
    const handle = await open(file, 'wx', 0o600);
    await handle.close();
  } catch (cause) {
    if (/** @type {NodeJS.ErrnoException} */ (cause).code !== 'EEXIST')
      throw unavailable(cause);
  }
  const info = await lstat(file).catch((cause) => {
    throw unavailable(cause);
  });
  if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1) {
    const error = new ContentError(
      `${label}協調檔不是獨立的一般檔案，未開始操作；請先停止所有相關程序，再檢查 ${name}。`,
      409
    );
    error.code = `${codePrefix}_LOCK_INVALID`;
    throw error;
  }
  const { DatabaseSync } = await import('node:sqlite');
  let db, result, failure;
  let acquired = false,
    failed = false;
  try {
    db = new DatabaseSync(file);
    db.exec('PRAGMA busy_timeout = 0');
    db.exec('CREATE TABLE IF NOT EXISTS writer_lock (id INTEGER PRIMARY KEY)');
    db.exec('BEGIN IMMEDIATE');
    acquired = true;
    result = await operation();
  } catch (cause) {
    failed = true;
    failure = cause;
    if (
      !acquired &&
      [5, 6].includes(/** @type {SqliteError} */ (cause)?.errcode & 0xff)
    ) {
      failure = new ContentError(
        `另一個程序正在更新${label}，本次未開始操作；請等它完成後重新讀取目前狀態，再明確操作。`,
        busyStatus
      );
      failure.code = `${codePrefix}_BUSY`;
      failure.cause = cause;
    } else if (
      !acquired &&
      [11, 26].includes(/** @type {SqliteError} */ (cause)?.errcode & 0xff)
    ) {
      failure = new ContentError(
        `${label}協調檔無法讀取，未開始操作；請先停止所有相關程序，再移除衍生的 ${name} 後重試，保留完整來源與恢復紀錄。`,
        409
      );
      failure.code = `${codePrefix}_LOCK_INVALID`;
      failure.cause = cause;
    } else if (!acquired) failure = unavailable(cause);
  } finally {
    try {
      // Close rolls back the empty transaction. OS locks are released even
      // after SIGKILL; no PID files or stale-lock deletion are required.
      db?.close();
    } catch (cause) {
      if (!failed) {
        failed = true;
        failure = new ContentError(
          `${label}協調鎖的釋放尚未確認；內容可能已完整寫入，請重讀目前狀態，不要盲目重送。`,
          503
        );
        failure.code = `${codePrefix}_WRITE_UNCONFIRMED`;
        failure.cause = cause;
      }
    }
  }
  if (failed) throw failure;
  // Not failed: the operation ran and returned.
  return /** @type {Awaited<T>} */ (result);
}
