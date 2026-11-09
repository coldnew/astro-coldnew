import { lstat, mkdir, open } from 'node:fs/promises';
import path from 'node:path';
import { ContentError } from './content-errors.mjs';

function unavailable(cause) {
  const error = new ContentError(
    `未能取得發布協調鎖，本次未開始寫入；請檢查目錄權限與磁碟空間，再重新讀取發布狀態。${cause instanceof Error ? cause.message : String(cause)}`,
    503
  );
  error.code = 'PUBLICATION_LOCK_UNAVAILABLE';
  error.cause = cause;
  return error;
}
/** An OS-backed SQLite transaction coordinates writers, not publication data.
 * Read-only status/export needs no lock: it reads one atomic manifest and
 * immutable files. A killed process releases this lock without stale PID files.
 */
export async function withPublicationLock(root, operation) {
  const file = path.join(root, '.publication-writer.sqlite');
  try {
    await mkdir(root, { recursive: true });
  } catch (cause) {
    throw unavailable(cause);
  }
  try {
    const handle = await open(file, 'wx', 0o600);
    await handle.close();
  } catch (error) {
    if (error.code !== 'EEXIST') throw unavailable(error);
  }
  const info = await lstat(file).catch((cause) => {
    throw unavailable(cause);
  });
  if (!info.isFile() || info.isSymbolicLink()) {
    const error = new ContentError(
      '發布協調檔不是一般檔案，未開始寫入；請先停止所有發布程序，再檢查 .publication-writer.sqlite。',
      409
    );
    error.code = 'PUBLICATION_LOCK_INVALID';
    throw error;
  }
  // Lazy import keeps static exports and status-only callers independent of
  // SQLite. No source data or history is stored in this runtime-only database.
  const { DatabaseSync } = await import('node:sqlite');
  let db, result, failure;
  let acquired = false;
  let failed = false;
  try {
    db = new DatabaseSync(file);
    db.exec('PRAGMA busy_timeout = 0');
    db.exec(
      'CREATE TABLE IF NOT EXISTS publication_writer (id INTEGER PRIMARY KEY)'
    );
    db.exec('BEGIN IMMEDIATE');
    acquired = true;
    result = await operation();
  } catch (cause) {
    failed = true;
    failure = cause;
    if (!acquired && [5, 6].includes(cause?.errcode & 0xff)) {
      failure = new ContentError(
        '另一個程序正在更新公開快照，本次未開始寫入；請等它完成後重新讀取發布狀態，再明確操作。',
        409
      );
      failure.code = 'PUBLICATION_BUSY';
      failure.cause = cause;
    } else if (!acquired && [11, 26].includes(cause?.errcode & 0xff)) {
      failure = new ContentError(
        '發布協調檔無法讀取，未開始寫入；請先停止所有發布程序，再移除衍生的 .publication-writer.sqlite 後重試，保留 manifest、快照與附件。',
        409
      );
      failure.code = 'PUBLICATION_LOCK_INVALID';
      failure.cause = cause;
    } else if (!acquired) {
      failure = unavailable(cause);
    }
  } finally {
    try {
      // Closing rolls back the empty coordination transaction and releases
      // SQLite's OS lock, including on errors. SIGKILL releases it in the OS.
      db?.close();
    } catch (cause) {
      if (!failed) {
        failed = true;
        failure = new ContentError(
          '發布協調鎖的釋放尚未確認；內容可能已完整切換，請重讀發布狀態，不要盲目重送。',
          503
        );
        failure.code = 'PUBLICATION_WRITE_UNCONFIRMED';
        failure.cause = cause;
      }
    }
  }
  if (failed) throw failure;
  return result;
}
