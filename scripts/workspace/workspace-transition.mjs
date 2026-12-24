// @ts-check
import { AsyncLocalStorage } from 'node:async_hooks';
import { constants } from 'node:fs';
import { open, realpath, unlink } from 'node:fs/promises';
import path from 'node:path';
import { atomicJson } from '../content/atomic-json.mjs';
import { ContentError } from '../content/content-errors.mjs';
import { addNoteTiming } from '../lib/note-timing.mjs';
import { currentProcessGroup, processGroupActive } from '../process-group.mjs';
import { withWriterLock } from './writer-lock.mjs';

const NAME = '.workspace-transition.json';
const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const HASH = /^[a-f0-9]{64}$/;
/**
 * @typedef {{ id: string, token: string, workerGroup: number }} TransitionDescriptor
 * @typedef {Readonly<TransitionDescriptor & { version: number, root: string, startedAt: string }>} TransitionRecord
 */

/** @type {Map<string, Promise<unknown>>} */
const pendingSources = new Map();
/** @type {AsyncLocalStorage<{ key: string, active: boolean }>} */
const sourceScope = new AsyncLocalStorage();
const configuration = {
  name: '.workspace-writer.sqlite',
  label: '筆記工作區',
  codePrefix: 'WORKSPACE',
  busyStatus: 503,
  createRoot: false,
};
/**
 * @param {string} message
 * @param {string} [code]
 */
function problem(message, code = 'WORKSPACE_TRANSITION_PENDING') {
  const error = new ContentError(message, 409);
  error.code = code;
  return error;
}
/** @param {any} value a descriptor or a parsed record, checked here */
function identity(value) {
  if (
    !value ||
    !UUID.test(value.id ?? '') ||
    !HASH.test(value.token ?? '') ||
    !Number.isSafeInteger(value.workerGroup) ||
    value.workerGroup <= 1
  )
    throw problem('無效的工作區切換確認。', 'WORKSPACE_TRANSITION_INVALID');
}
/**
 * @param {string} root
 * @returns {Promise<TransitionRecord | null>}
 */
async function readMarker(root) {
  let handle;
  try {
    handle = await open(
      path.join(root, NAME),
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
    );
    const info = await handle.stat();
    if (!info.isFile() || info.nlink !== 1 || info.size > 16 * 1024)
      throw new Error('Not an independent bounded record');
    const buffer = Buffer.alloc(info.size + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(
        buffer,
        length,
        buffer.length - length,
        length
      );
      if (!bytesRead) break;
      length += bytesRead;
    }
    const after = await handle.stat();
    if (
      length !== info.size ||
      info.ctimeMs !== after.ctimeMs ||
      info.mtimeMs !== after.mtimeMs
    )
      throw new Error('Record changed during read');
    const record = JSON.parse(buffer.subarray(0, length).toString('utf8'));
    identity(record);
    if (
      record.version !== 1 ||
      record.root !== root ||
      typeof record.startedAt !== 'string' ||
      !Number.isFinite(Date.parse(record.startedAt)) ||
      Object.keys(record).sort().join(',') !==
        'id,root,startedAt,token,version,workerGroup'
    )
      throw new Error('Unsupported record');
    return record;
  } catch (cause) {
    if (/** @type {NodeJS.ErrnoException} */ (cause).code === 'ENOENT')
      return null;
    throw problem(
      '工作區切換紀錄無法核對，原檔與筆記保留；請先核對切換結果。',
      'WORKSPACE_TRANSITION_INVALID'
    );
  } finally {
    await handle?.close();
  }
}
/**
 * Must be called while holding the source lock, before any recovery-on-read.
 *
 * @param {string} root
 */
export async function assertWorkspaceReadable(root) {
  const canonical = await realpath(root);
  if (await readMarker(canonical))
    throw problem(
      '工作區切換尚待核對，筆記讀寫暫停；未恢復改名或覆寫任何來源。'
    );
}
/**
 * @template T
 * @param {string} root
 * @param {() => T | Promise<T>} operation
 * @returns {Promise<Awaited<T>>}
 */
export async function withWorkspaceSource(root, operation) {
  const key = path.resolve(root);
  const parent = sourceScope.getStore();
  // The async function resolves a returned promise; the cast says so.
  if (parent?.active && parent.key === key)
    return /** @type {Awaited<T>} */ (operation());
  const queuedAt = performance.now();
  const previous = pendingSources.get(key) ?? Promise.resolve();
  const next = previous
    .catch(() => {})
    .then(() =>
      withWriterLock(
        root,
        async () => {
          addNoteTiming('queue', performance.now() - queuedAt);
          await assertWorkspaceReadable(root);
          const scope = { key, active: true };
          try {
            return await sourceScope.run(scope, operation);
          } finally {
            scope.active = false;
          }
        },
        configuration
      )
    );
  pendingSources.set(key, next);
  try {
    return await next;
  } finally {
    if (pendingSources.get(key) === next) pendingSources.delete(key);
  }
}

/**
 * @param {string} root
 * @param {TransitionRecord} expected
 */
async function clear(root, expected) {
  if (JSON.stringify(await readMarker(root)) !== JSON.stringify(expected))
    throw problem('工作區切換紀錄已改變，未解除保護。');
  await unlink(path.join(root, NAME));
  const directory = await open(root, 'r');
  try {
    await directory.sync();
  } catch {
    throw problem(
      '來源已核對，但解除切換保護的持久化結果尚未確認；請先重新讀取。',
      'WORKSPACE_TRANSITION_UNCONFIRMED'
    );
  } finally {
    await directory.close();
  }
}
/**
 * The owner must prove its entire filesystem transition before the marker clears.
 *
 * @template R
 * @param {string} root
 * @param {TransitionDescriptor} descriptor
 * @param {(record: TransitionRecord) => R | Promise<R>} apply
 * @param {(record: TransitionRecord, result: Awaited<R>) => unknown} verify
 * @param {() => unknown} [preflight]
 */
export async function runWorkspaceTransition(
  root,
  descriptor,
  apply,
  verify,
  preflight = undefined
) {
  identity(descriptor);
  if (
    (await currentProcessGroup()) !== descriptor.workerGroup ||
    ![process.pid, process.ppid].includes(descriptor.workerGroup)
  )
    throw problem(
      '工作區切換必須由目前的獨立工作群組執行。',
      'WORKSPACE_TRANSITION_INVALID'
    );
  if (typeof apply !== 'function' || typeof verify !== 'function')
    throw problem('工作區切換需要執行與完成核對程序。');
  return withWriterLock(
    root,
    async () => {
      const canonical = await realpath(root);
      if (await readMarker(canonical))
        throw problem('先前工作區切換尚未核對，未重送。');
      await preflight?.();
      const record = Object.freeze({
        version: 1,
        root: canonical,
        id: descriptor.id,
        token: descriptor.token,
        workerGroup: descriptor.workerGroup,
        startedAt: new Date().toISOString(),
      });
      await atomicJson(path.join(canonical, NAME), record);
      const result = await apply(record);
      if ((await verify(record, result)) !== true)
        throw problem('工作區切換結果尚未證明完整，已保留保護紀錄。');
      await clear(canonical, record);
      return result;
    },
    configuration
  );
}
/**
 * Recovery never reruns apply; a separate worker must verify the stopped owner.
 *
 * @param {string} root
 * @param {TransitionDescriptor} descriptor
 * @param {(record: TransitionRecord | null) => unknown} verify
 * @param {{ allowMissing?: boolean }} [options]
 */
export async function recoverWorkspaceTransition(
  root,
  descriptor,
  verify,
  { allowMissing = false } = {}
) {
  identity(descriptor);
  if ((await currentProcessGroup()) !== descriptor.workerGroup)
    throw problem(
      '恢復工作群組與目前程序不符。',
      'WORKSPACE_TRANSITION_INVALID'
    );
  if (typeof verify !== 'function')
    throw problem('工作區恢復需要明確核對程序。');
  return withWriterLock(
    root,
    async () => {
      const canonical = await realpath(root);
      const record = await readMarker(canonical);
      if (!record && allowMissing) {
        if ((await verify(null)) !== true)
          throw problem('來源／Git／index 的完整狀態尚未證明。');
        return { id: descriptor.id, recovered: true };
      }
      if (
        !record ||
        record.id !== descriptor.id ||
        record.token !== descriptor.token
      )
        throw problem('工作區切換確認不符，未解除保護。');
      if (
        record.workerGroup === descriptor.workerGroup ||
        (await processGroupActive(record.workerGroup))
      )
        throw problem(
          '原切換工作群組仍存在或未分離，未恢復或解除保護。',
          'WORKSPACE_TRANSITION_BUSY'
        );
      if ((await verify(Object.freeze(record))) !== true)
        throw problem('來源／Git／index 的完整狀態尚未證明，未解除保護。');
      await clear(canonical, record);
      return { id: record.id, recovered: true };
    },
    configuration
  );
}
