// @ts-check
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, realpath, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { parseKnowledge } from '../../src/lib/knowledge-syntax.ts';
import { applyNotePatch, isNotePatch } from '../../src/lib/note-patch.ts';
import { timeNotePhase, timeNotePhaseSync } from '../lib/note-timing.mjs';
import { ContentError } from './content-errors.mjs';

/** @import { NotePatch } from '../../src/lib/note-patch.ts' */
/** @import { ContentStore, NotePayload, StoredPage } from './note-types' */

/**
 * A durable save receipt as stored on disk; `read()` validates the fields.
 * @typedef {{
 *   version: number,
 *   id: string,
 *   digest: string,
 *   workspaceId: string,
 *   documentId: string,
 *   creating: boolean,
 *   baseRevision?: string,
 *   agentBefore?: string | null,
 *   expectedRevision?: string,
 *   resultRevision?: string,
 *   state: 'intent' | 'prepared' | 'committed' | 'completed' | 'not-applied',
 *   startedAt: string,
 * }} SaveReceipt
 * @typedef {{ requestId: string, post: StoredPage, replayed: boolean }} SaveResult
 * @typedef {{
 *   path: string,
 *   revision: string | undefined,
 *   frontmatter: Record<string, any>,
 *   markdown: string | undefined,
 *   preserveEmptyFields?: string[],
 *   createId?: string,
 *   prepareWrite: (candidate: StoredPage) => Promise<void>,
 *   commitWrite: (candidate: StoredPage) => Promise<void>,
 * }} SaveInput What `save` receives; it calls both hooks around its write.
 */

/** @type {Map<string, Promise<unknown>>} */
const queues = new Map();
/** @param {unknown} id */
const validId = (id) =>
  typeof id === 'string' &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id);
/** @type {(value: any) => any} walks parsed JSON of any shape */
const canonical = (value) =>
  Array.isArray(value)
    ? value.map(canonical)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .filter((key) => value[key] !== undefined)
            .map((key) => [key, canonical(value[key])])
        )
      : value;

/**
 * Durable receipts contain identity and hashes, never note bodies or API credentials.
 * @param {{
 *   directory: string,
 *   baseDirectory?: string,
 *   store: Pick<ContentStore, 'list' | 'read'>,
 *   save: (input: SaveInput) => Promise<StoredPage>,
 * }} options
 */
export function createReliableNoteSave({
  directory,
  baseDirectory = path.dirname(directory),
  store,
  save,
}) {
  const configuredBase = path.resolve(baseDirectory);
  const relative = path.relative(configuredBase, path.resolve(directory));
  if (relative.startsWith('..') || path.isAbsolute(relative))
    throw new ContentError('儲存紀錄必須位於工作區內。', 409);
  let root = path.resolve(directory);
  /** @type {Promise<void> | undefined} */
  let location;
  const locate = () => {
    location ??= (async () => {
      await mkdir(configuredBase, { recursive: true, mode: 0o700 });
      const base = await realpath(configuredBase);
      root = path.join(base, relative);
      let current = base;
      for (const segment of relative.split(path.sep).filter(Boolean)) {
        current = path.join(current, segment);
        try {
          if ((await realpath(current)) !== current)
            throw new ContentError('儲存紀錄路徑無效。', 409);
        } catch (error) {
          if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT')
            throw error;
        }
      }
    })().catch((error) => {
      location = undefined;
      throw error;
    });
    return location;
  };
  /** @param {string} id */
  const file = (id) => path.join(root, `${id}.json`);
  /**
   * @param {string} id
   * @returns {Promise<SaveReceipt | null>}
   */
  async function read(id) {
    try {
      if ((await realpath(file(id))) !== file(id))
        throw new ContentError('儲存紀錄路徑無效。', 409);
      const record = JSON.parse(await readFile(file(id), 'utf8'));
      if (
        record.version !== 1 ||
        record.id !== id ||
        (record.agentBefore !== undefined &&
          record.agentBefore !== null &&
          typeof record.agentBefore !== 'string') ||
        typeof record.documentId !== 'string' ||
        !record.documentId.trim() ||
        typeof record.creating !== 'boolean' ||
        (record.creating && !validId(record.documentId)) ||
        (record.expectedRevision !== undefined &&
          !/^[a-f0-9]{64}$/.test(record.expectedRevision)) ||
        (record.resultRevision !== undefined &&
          !/^[a-f0-9]{64}$/.test(record.resultRevision)) ||
        typeof record.digest !== 'string' ||
        !/^[a-f0-9]{64}$/.test(record.digest) ||
        typeof record.workspaceId !== 'string' ||
        ![
          'intent',
          'prepared',
          'committed',
          'completed',
          'not-applied',
        ].includes(record.state)
      )
        throw new ContentError('儲存紀錄格式不相容，請先檢查紀錄。', 409);
      return record;
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
        return null;
      throw error;
    }
  }
  /** @param {SaveReceipt} record */
  const write = (record) => timeNotePhase('receipt', () => writeRecord(record));
  /** @param {SaveReceipt} record */
  async function writeRecord(record) {
    await mkdir(root, { recursive: true, mode: 0o700 });
    if ((await realpath(root)) !== root)
      throw new ContentError('儲存紀錄路徑無效。', 409);
    const temp = path.join(root, `.${randomUUID()}.tmp`);
    try {
      const handle = await open(temp, 'wx', 0o600);
      try {
        await handle.writeFile(`${JSON.stringify(record, null, 2)}\n`);
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(temp, file(record.id));
      const dir = await open(root, 'r');
      try {
        await dir.sync();
      } finally {
        await dir.close();
      }
    } finally {
      await rm(temp, { force: true });
    }
  }
  /** @param {SaveReceipt} record */
  async function current(record) {
    const page = (await store.list()).find(
      (page) => page.id === record.documentId
    );
    if (!page) return null;
    if (page.workspaceId !== record.workspaceId)
      throw new ContentError('此筆記已移動到其他工作區，請重新開啟檢查。', 409);
    return store.read(page.path);
  }
  /**
   * @param {NotePayload} payload
   * @param {{ agentBefore?: string | null }} [options]
   * @returns {Promise<SaveResult>}
   */
  async function run(payload, { agentBefore } = {}) {
    if (
      !validId(payload?.requestId) ||
      (payload.patch === undefined
        ? typeof payload.markdown !== 'string'
        : !isNotePatch(payload.patch) ||
          payload.markdown !== undefined ||
          payload.revision !== payload.patch.baseRevision ||
          typeof payload.path !== 'string') ||
      !payload.frontmatter ||
      typeof payload.frontmatter !== 'object' ||
      Array.isArray(payload.frontmatter)
    )
      throw new ContentError('無效的儲存請求。');
    if (
      payload.preserveEmptyFields !== undefined &&
      (!Array.isArray(payload.preserveEmptyFields) ||
        !payload.preserveEmptyFields.every(
          (/** @type {unknown} */ key) => typeof key === 'string'
        ))
    )
      throw new ContentError('無效的空值屬性設定。');
    /**
     * @type {{
     *   path: string,
     *   revision: string | undefined,
     *   frontmatter: Record<string, any>,
     *   markdown?: string,
     *   patch?: NotePatch,
     *   preserveEmptyFields?: string[],
     * }}
     */
    const input = {
      path: payload.path,
      revision: payload.revision,
      frontmatter: payload.frontmatter,
      ...(payload.patch === undefined
        ? { markdown: payload.markdown }
        : { patch: payload.patch }),
      ...(payload.preserveEmptyFields !== undefined
        ? { preserveEmptyFields: payload.preserveEmptyFields }
        : {}),
    };
    const digest = createHash('sha256')
      .update(JSON.stringify(canonical(input)))
      .digest('hex');
    let record = await read(payload.requestId);
    if (record && record.digest !== digest)
      throw new ContentError(
        '同一儲存識別碼不能用來送出不同內容，原稿仍保留。',
        409
      );
    if (!record) {
      const previous = payload.revision ? await store.read(payload.path) : null;
      const parent = payload.frontmatter.parentId
        ? (await store.list()).find(
            (page) => page.id === payload.frontmatter.parentId
          )
        : null;
      const workspaceId =
        payload.frontmatter.workspaceId ??
        previous?.workspaceId ??
        parent?.workspaceId ??
        'personal';
      if (
        typeof workspaceId !== 'string' ||
        !/^[a-z0-9-]{1,80}$/.test(workspaceId)
      )
        throw new ContentError('無效的工作區。');
      record = {
        version: 1,
        id: payload.requestId,
        digest,
        workspaceId,
        documentId: previous?.id ?? randomUUID(),
        creating: !payload.revision,
        baseRevision: payload.revision,
        ...(agentBefore !== undefined ? { agentBefore } : {}),
        state: 'intent',
        startedAt: new Date().toISOString(),
      };
      await write(record);
    } else {
      const post = await current(record);
      if (
        post &&
        record.expectedRevision &&
        post.revision === (record.resultRevision ?? record.expectedRevision)
      ) {
        if (post.frontmatter.deletedAt)
          throw new ContentError('此筆記已移到垃圾桶，未重送原寫入。', 409);
        await write({
          ...record,
          state: 'completed',
          resultRevision: post.revision,
        });
        return { requestId: record.id, post, replayed: true };
      }
      if (['prepared', 'committed', 'completed'].includes(record.state))
        throw new ContentError(
          '先前儲存的結果已變更或無法確認，未重送舊寫入。請重新開啟檢查，本機草稿仍保留。',
          409
        );
      if (record.creating && post)
        throw new ContentError('建立的筆記已存在，請重新開啟檢查。', 409);
      if (
        !record.creating &&
        (!post || post.revision !== record.baseRevision)
      ) {
        const error = new ContentError('筆記已在別處變更，未重送舊寫入。', 409);
        if (post && record.state === 'not-applied')
          error.code = 'NOTE_SAVE_REVISION_CONFLICT';
        throw error;
      }
    }
    const intent = record;
    let committed = false;
    let prepared = false;
    try {
      let markdown = input.markdown;
      if (input.patch) {
        const base = await store.read(input.path);
        if (base.id !== input.patch.pageId || base.frontmatter.deletedAt)
          throw new ContentError('局部修改的筆記身分不符或已回收。', 409);
        if (base.revision !== input.patch.baseRevision)
          throw new ContentError('局部修改的版本已變更。', 409);
        try {
          markdown = timeNotePhaseSync('validation', () => {
            // Checked by `if (input.patch)` just above.
            const target = applyNotePatch(
              base.markdown,
              /** @type {NotePatch} */ (input.patch)
            );
            parseKnowledge(target, base.path.endsWith('.md') ? 'md' : 'mdx');
            return target;
          });
        } catch (error) {
          throw new ContentError(/** @type {Error} */ (error).message, 409);
        }
      }
      const { patch: _patch, ...sourceInput } = input;
      const post = await save({
        ...sourceInput,
        markdown,
        ...(record.creating ? { createId: record.documentId } : {}),
        // `record` is the receipt read or created above in both hooks.
        prepareWrite: async (candidate) => {
          if (
            candidate.id !== /** @type {SaveReceipt} */ (record).documentId ||
            candidate.workspaceId !==
              /** @type {SaveReceipt} */ (record).workspaceId
          )
            throw new ContentError('儲存目標身分已變更。', 409);
          record = {
            ...intent,
            state: 'prepared',
            expectedRevision: candidate.revision,
          };
          await write(record);
          prepared = true;
        },
        commitWrite: async (candidate) => {
          committed = true;
          record = {
            .../** @type {SaveReceipt} */ (record),
            state: 'committed',
            expectedRevision: candidate.revision,
          };
          await write(record);
        },
      });
      if (!prepared || !committed || post.id !== record.documentId)
        throw new ContentError('伺服器未確認完整儲存結果。', 409);
      await write({
        ...record,
        state: 'completed',
        resultRevision: post.revision,
      });
      return { requestId: record.id, post, replayed: false };
    } catch (error) {
      if (!committed) {
        await write({ ...record, state: 'not-applied' });
        if (
          !record.creating &&
          error instanceof ContentError &&
          error.status === 409
        ) {
          // Only a known uncommitted write may be retried with a new payload.
          const post = await current(record).catch(() => null);
          if (
            post &&
            post.revision !== record.baseRevision &&
            !post.frontmatter.deletedAt
          )
            error.code = 'NOTE_SAVE_REVISION_CONFLICT';
        }
      }
      throw error;
    }
  }
  /**
   * @param {NotePayload} payload
   * @param {{ agentBefore?: string | null }} [options]
   * @returns {Promise<SaveResult>}
   */
  async function execute(payload, options = {}) {
    if (!validId(payload?.requestId))
      throw new ContentError('無效的儲存識別碼。');
    await locate();
    const key = `${root}/${payload.requestId}`;
    const previous = queues.get(key) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(() => run(payload, options));
    queues.set(key, next);
    try {
      return await next;
    } finally {
      if (queues.get(key) === next) queues.delete(key);
    }
  }
  /** @param {string} requestId */
  async function receipt(requestId) {
    if (!validId(requestId)) throw new ContentError('無效的儲存識別碼。');
    await locate();
    return read(requestId);
  }
  return { execute, receipt };
}
