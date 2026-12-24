// @ts-check
/** @import { ContentStore, NotePayload, StoredPage } from './note-types' */
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { withWriterLock } from '../workspace/writer-lock.mjs';
import { atomicJson } from './atomic-json.mjs';
import { ContentError } from './content-errors.mjs';

/** @type {Map<string, Promise<unknown>>} */
const queues = new Map();
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const REVISION = /^[0-9a-f]{64}$/;
const MAX_READS = 16;
/** @type {((value?: unknown) => void)[]} */
const readWaiters = [];
let activeReads = 0;
// Linked database views and separate tabs can request recovery concurrently.
// Bound JSON handles across all readers, rather than only within one request.
/**
 * @param {string} file
 * @returns {Promise<any>} parsed JSON, checked by the caller
 */
async function readJson(file) {
  if (activeReads >= MAX_READS)
    await new Promise((resolve) => readWaiters.push(resolve));
  else activeReads++;
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } finally {
    const next = readWaiters.shift();
    if (next) next();
    else activeReads--;
  }
}
// A pending CSV import can have thousands of receipts. Keep open files bounded
// on Node versions whose readFile implementation opens each file separately.
/**
 * @template T, R
 * @param {T[]} items
 * @param {(item: T, index: number) => Promise<R>} read
 * @returns {Promise<R[]>}
 */
async function readInBatches(items, read) {
  /** @type {R[]} */
  const values = [];
  for (let offset = 0; offset < items.length; offset += MAX_READS) {
    const batch = await Promise.allSettled(
      items
        .slice(offset, offset + MAX_READS)
        .map((item, index) => read(item, offset + index))
    );
    const failure = batch.find((result) => result.status === 'rejected');
    if (failure) throw failure.reason;
    // No result was rejected: checked just above.
    values.push(
      ...batch.map(
        (result) => /** @type {PromiseFulfilledResult<R>} */ (result).value
      )
    );
  }
  return values;
}
/**
 * @param {StoredPage} page
 * @returns {OperationTarget}
 */
const reference = (page) => ({
  id: page.id,
  path: page.path,
  revision: page.revision,
  workspaceId: page.workspaceId,
});

/**
 * @typedef {{ id: string, path: string, revision: string, workspaceId: string }} OperationTarget
 * @typedef {{
 *   id: string,
 *   path: string,
 *   workspaceId: string,
 *   revision: string | null,
 *   expectedRevision?: string,
 *   confirmed?: boolean,
 * }} ReceiptTarget A scope entry or a write receipt as read back from disk.
 * @typedef {{
 *   [key: string]: unknown,
 *   version: number,
 *   id: string,
 *   label: string,
 *   startedAt: string,
 *   state: string,
 *   reviewedAt?: string,
 *   scope: ReceiptTarget[],
 *   steps: ReceiptTarget[],
 * }} OperationRecord The owner id is stored under `ownerKey`.
 * @typedef {{ step: ReceiptTarget | null, payload: NotePayload, file?: string }} PreparedReceipt
 */

/**
 * Receipts only: never stores old bodies or replays old mutations.
 *
 * @param {{
 *   directory: string,
 *   store: ContentStore,
 *   writeJson?: typeof atomicJson,
 *   ownerKey?: string,
 *   noun?: string,
 *   codePrefix?: string,
 *   scope?: (owner: StoredPage, pages: StoredPage[], relatedId?: any) => OperationTarget[] | Promise<OperationTarget[]>,
 * }} options
 */
export function createFileOperationReceipts({
  directory,
  store,
  writeJson = atomicJson,
  ownerKey = 'ownerId',
  noun = '文件',
  codePrefix = 'FILE_OPERATION',
  scope: selectScope = (owner) => [reference(owner)],
}) {
  /** @type {AsyncLocalStorage<OperationRecord>} */
  const context = new AsyncLocalStorage();
  /**
   * @template T
   * @param {() => T | Promise<T>} operation
   */
  const lock = (operation) =>
    withWriterLock(directory, operation, {
      name: '.workspace-writer.sqlite',
      label: `${noun}操作紀錄`,
      codePrefix,
    });
  /** @param {string} id */
  const fileFor = (id) => {
    if (!UUID.test(id)) throw new ContentError(`無效的${noun}操作紀錄`, 400);
    return path.join(directory, `${id}.json`);
  };
  /**
   * @param {string} id
   * @returns {Promise<OperationRecord>}
   */
  async function read(id) {
    const file = fileFor(id);
    const info = await lstat(file);
    if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1)
      throw new ContentError(
        `${noun}操作紀錄不是獨立的一般檔案，請先保留來源並檢查`,
        409
      );
    /** @type {OperationRecord} validated below */
    const record = await readJson(file);
    if (
      record.version !== 1 ||
      record.id !== id ||
      typeof record[ownerKey] !== 'string' ||
      typeof record.label !== 'string' ||
      typeof record.startedAt !== 'string' ||
      !Number.isFinite(Date.parse(record.startedAt)) ||
      !['pending', 'completed', 'reviewed'].includes(record.state) ||
      !Array.isArray(record.scope) ||
      !Array.isArray(record.steps) ||
      [...record.scope, ...record.steps].some(
        (/** @type {any} */ item) =>
          !item ||
          typeof item !== 'object' ||
          typeof item.id !== 'string' ||
          typeof item.path !== 'string' ||
          typeof item.workspaceId !== 'string' ||
          (item.revision !== null && !REVISION.test(item.revision)) ||
          (item.expectedRevision !== undefined &&
            !REVISION.test(item.expectedRevision))
      )
    )
      throw new ContentError(
        `${noun}操作紀錄格式損壞，請先保留紀錄與來源並檢查`,
        409
      );
    if (record.state === 'pending') {
      /** @type {string[]} */
      let names;
      let confirmed = 0;
      try {
        const info = await lstat(path.join(directory, id));
        if (!info.isDirectory() || info.isSymbolicLink())
          throw new ContentError(`${noun}收據目錄不是一般目錄`, 409);
        // Read the monotonic acknowledgement before enumerating immutable
        // receipts, so an active writer cannot acknowledge a newer snapshot.
        try {
          const file = path.join(directory, id, 'confirmed.json');
          const info = await lstat(file);
          if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1)
            throw new ContentError(`${noun}確認收據不是獨立的一般檔案`, 409);
          confirmed = (await readJson(file)).count;
          if (!Number.isSafeInteger(confirmed) || confirmed < 0)
            throw new ContentError(`${noun}確認收據格式損壞`, 409);
        } catch (error) {
          if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT')
            throw error;
        }
        names = (await readdir(path.join(directory, id))).filter(
          (name) =>
            !/^\.(?:[1-9][0-9]*|confirmed)\.json\.[0-9a-f-]+\.tmp$/.test(name)
        );
      } catch (error) {
        if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT')
          throw error;
        names = [];
      }
      record.steps = await readInBatches(
        names
          .filter((name) => name !== 'confirmed.json')
          .sort((a, b) => Number(a.split('.')[0]) - Number(b.split('.')[0])),
        async (name, index) => {
          if (name !== `${index + 1}.json`)
            throw new ContentError(`無法辨識的${noun}寫入收據`, 409);
          const file = path.join(directory, id, name);
          const info = await lstat(file);
          if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1)
            throw new ContentError(`${noun}寫入收據不是獨立的一般檔案`, 409);
          const step = await readJson(file);
          if (
            !step ||
            typeof step.id !== 'string' ||
            typeof step.path !== 'string' ||
            typeof step.workspaceId !== 'string' ||
            !REVISION.test(step.expectedRevision) ||
            (step.revision !== null && !REVISION.test(step.revision))
          )
            throw new ContentError(`${noun}寫入收據格式損壞`, 409);
          return step;
        }
      );
      if (confirmed > record.steps.length)
        throw new ContentError(`${noun}確認收據缺少對應來源版本`, 409);
      record.steps.forEach((step, index) => {
        step.confirmed = index < confirmed;
      });
    }
    return record;
  }
  async function records() {
    /** @type {string[]} */
    let names;
    try {
      names = await readdir(directory);
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
        return [];
      throw error;
    }
    /** @type {OperationRecord[]} */
    const result = [];
    // Do not multiply the per-record file limit across pending operations.
    for (const name of names.filter((name) => name.endsWith('.json'))) {
      if (!UUID.test(name.slice(0, -5)))
        throw new ContentError(
          `發現無法辨識的${noun}操作紀錄，請先保留並檢查`,
          409
        );
      result.push(await read(name.slice(0, -5)));
    }
    return result;
  }
  /**
   * @param {unknown} ownerId
   * @param {unknown} [workspaceId]
   */
  async function pending(ownerId, workspaceId) {
    const unresolved = (await records()).filter(
      (record) =>
        record.state === 'pending' &&
        (ownerId
          ? record[ownerKey] === ownerId ||
            record.scope.some((item) => item.id === ownerId)
          : record.scope.some((item) => item.workspaceId === workspaceId))
    );
    if (!unresolved.length) return [];
    const pages = await store.list();
    /** @type {Map<string, StoredPage>} */
    const currentPages = new Map();
    for (const page of pages) {
      const key = JSON.stringify([page.workspaceId, page.id]);
      if (!currentPages.has(key)) currentPages.set(key, page);
    }
    return unresolved.map((record) => {
      const targets = new Map(record.scope.map((item) => [item.id, item]));
      for (const step of record.steps) targets.set(step.id, step);
      return {
        id: record.id,
        ...(ownerKey === 'databaseId' ? {} : { ownerId: record[ownerKey] }),
        label: record.label,
        startedAt: record.startedAt,
        confirmed: record.steps.filter((step) => step.confirmed).length,
        prepared: record.steps.length,
        targets: [...targets.values()].map((target) => {
          const current = currentPages.get(
            JSON.stringify([target.workspaceId, target.id])
          );
          const status = !current
            ? 'missing'
            : current.revision === target.expectedRevision
              ? 'written'
              : current.revision === target.revision
                ? 'unchanged'
                : 'changed';
          return { id: target.id, path: current?.path ?? target.path, status };
        }),
      };
    });
  }
  /**
   * @template T
   * @param {string} ownerId
   * @param {string} label
   * @param {() => T | Promise<T>} operation
   * @param {unknown} [relatedId]
   */
  function run(ownerId, label, operation, relatedId) {
    const key = path.resolve(directory);
    const previous = queues.get(key) ?? Promise.resolve();
    const running = previous.then(() =>
      runLocked(ownerId, label, operation, relatedId)
    );
    const settled = running
      .catch(() => {})
      .finally(() => {
        if (queues.get(key) === settled) queues.delete(key);
      });
    queues.set(key, settled);
    return running;
  }
  /**
   * @template T
   * @param {string} ownerId
   * @param {string} label
   * @param {() => T | Promise<T>} operation
   * @param {unknown} [relatedId]
   */
  async function runLocked(ownerId, label, operation, relatedId) {
    return lock(async () => {
      const pages = await store.list();
      const owner = pages.find(
        (page) => page.id === ownerId && !page.deletedAt
      );
      if (!owner) throw new ContentError(`找不到這個${noun}`, 404);
      const scope = await selectScope(owner, pages, relatedId);
      /** @type {OperationRecord} */
      const record = {
        version: 1,
        id: randomUUID(),
        [ownerKey]: ownerId,
        label,
        startedAt: new Date().toISOString(),
        state: 'pending',
        scope,
        steps: [],
      };
      return context.run(record, async () => {
        let result;
        try {
          result = await operation();
        } catch (cause) {
          if (!record.steps.length) throw cause;
          // An operation may reject with any value, `null` and `undefined` included.
          const details =
            /** @type {{ status?: number, code?: string } | null | undefined} */ (
              cause
            );
          const error = new ContentError(
            `${cause instanceof Error ? cause.message : String(cause)}；請重新開啟${noun}核對操作紀錄與目前來源，不要直接重送舊操作。紀錄本身也可能因磁碟錯誤未能完整保存。`,
            details?.status ?? 503
          );
          error.code = details?.code ?? `${codePrefix}_PARTIAL`;
          error.cause = cause;
          throw error;
        }
        // A completed marker confirms the entire callback, not just its last saved page.
        if (record.steps.length) {
          record.state = 'completed';
          await writeJson(fileFor(record.id), record);
        }
        return result;
      });
    });
  }
  /**
   * @param {OperationRecord} record
   * @param {NotePayload} payload
   */
  function prepare(record, payload) {
    // `payload` is set just below.
    const receipt = /** @type {PreparedReceipt} */ ({ step: null });
    receipt.payload = {
      ...payload,
      prepareWrite: async (/** @type {StoredPage} */ confirmation) => {
        await payload.prepareWrite?.(confirmation);
        receipt.step = {
          ...confirmation,
          revision: payload.revision ?? null,
          expectedRevision: confirmation.revision,
          confirmed: false,
        };
        if (!record.steps.length) {
          await mkdir(path.join(directory, record.id), { recursive: true });
          // The root directory sync also persists the receipt directory entry.
          await writeJson(fileFor(record.id), record);
        }
        record.steps.push(receipt.step);
        receipt.file = path.join(
          directory,
          record.id,
          `${record.steps.length}.json`
        );
        await writeJson(receipt.file, receipt.step);
      },
    };
    return receipt;
  }
  /**
   * @template {{ id: string, revision: string }} T
   * @param {(payloads: NotePayload[]) => T[] | Promise<T[]>} write
   * @param {NotePayload[]} payloads
   * @returns {Promise<T[]>}
   */
  async function saveMany(write, payloads) {
    const record = context.getStore();
    if (!record) return write(payloads);
    const receipts = payloads.map((payload) => prepare(record, payload));
    // Preserve the caller's whole-batch preflight and coordination.
    const result = await write(receipts.map((receipt) => receipt.payload));
    if (
      !Array.isArray(result) ||
      result.length !== receipts.length ||
      receipts.some(
        (receipt, index) =>
          !receipt.step ||
          result[index]?.id !== receipt.step.id ||
          result[index]?.revision !== receipt.step.expectedRevision
      )
    )
      throw new ContentError(`${noun}寫入未提供版本收據，請先核對來源`, 503);
    if (receipts.length) {
      // All earlier writes and this returned batch are acknowledged. One small
      // checkpoint avoids rewriting N receipts (or an ever-growing journal).
      await writeJson(path.join(directory, record.id, 'confirmed.json'), {
        count: record.steps.length,
      });
      // Every receipt has a step: checked above.
      // biome-ignore format: keeps the JSDoc cast on `receipt.step`
      for (const receipt of receipts) /** @type {ReceiptTarget} */ (receipt.step).confirmed = true;
    }
    return result;
  }
  /**
   * @template {{ id: string, revision: string }} T
   * @param {(payload: NotePayload) => Promise<T>} write
   * @param {NotePayload} payload
   */
  async function save(write, payload) {
    const [result] = await saveMany(
      async ([prepared]) => [await write(prepared)],
      [payload]
    );
    return result;
  }
  /**
   * @param {unknown} ownerId
   * @param {unknown} id an operation id; `fileFor` refuses any non-UUID
   */
  async function review(ownerId, id) {
    return lock(async () => {
      const record = await read(/** @type {string} */ (id));
      if (
        record[ownerKey] !== ownerId &&
        !record.scope.some((item) => item.id === ownerId)
      )
        throw new ContentError(`這份紀錄不屬於目前${noun}`, 409);
      if (record.state === 'pending') {
        record.state = 'reviewed';
        record.reviewedAt = new Date().toISOString();
        await writeJson(fileFor(/** @type {string} */ (id)), record);
      }
      return { id, state: record.state };
    });
  }
  return { run, save, saveMany, pending, review };
}
