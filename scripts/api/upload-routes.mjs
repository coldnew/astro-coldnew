// @ts-check
/** @import { RouteServices } from './route-services' */
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ATTACHMENT_EXTENSIONS } from '../content/attachment-types.mjs';
import { writeAttachment } from '../content/attachment-write.mjs';
import { ContentError } from '../content/content-store.mjs';
import { TRANSCODE_EXTENSIONS } from '../content/video-transcode.mjs';
import { parseJsonObject } from './json-body.mjs';
import { PASS } from './route-table.mjs';

const CHUNK_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_CHUNK_BYTES = 8 * 1024 * 1024;
const CHUNK_IDLE_MS = 24 * 60 * 60 * 1000;
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_VIDEO_BYTES = 1024 * 1024 * 1024;
const CHUNK_ROOT = path.join(os.tmpdir(), 'notes-upload-chunks');

/**
 * @typedef {{
 *   dir: string,
 *   file: string,
 *   size: number,
 *   received: number,
 *   result?: unknown,
 *   timer: ReturnType<typeof setTimeout>,
 *   writing: Promise<void>,
 * }} ChunkSession
 */
/** @type {Map<string, ChunkSession>} */
const chunkSessions = new Map();

/** @param {string} id */
function sessionDir(id) {
  return path.join(CHUNK_ROOT, id);
}

/**
 * @param {ChunkSession} session
 */
async function saveMeta(session) {
  await writeFile(
    path.join(session.dir, 'meta.json'),
    JSON.stringify({
      size: session.size,
      received: session.received,
      result: session.result,
    })
  );
}

/** @param {string} id */
function dropSession(id) {
  const session = chunkSessions.get(id);
  if (!session) return;
  chunkSessions.delete(id);
  clearTimeout(session.timer);
  void rm(session.dir, { recursive: true, force: true });
}

/**
 * @param {string} id
 * @param {ChunkSession} session
 */
function touchSession(id, session) {
  clearTimeout(session.timer);
  session.timer = setTimeout(() => dropSession(id), CHUNK_IDLE_MS);
  session.timer.unref?.();
}

/**
 * @param {string} id
 * @returns {Promise<ChunkSession | undefined>}
 */
async function loadSession(id) {
  const current = chunkSessions.get(id);
  if (current) return current;
  const dir = sessionDir(id);
  try {
    const meta = JSON.parse(
      await readFile(path.join(dir, 'meta.json'), 'utf8')
    );
    if (
      !meta ||
      typeof meta.size !== 'number' ||
      typeof meta.received !== 'number'
    )
      return;
    /** @type {ChunkSession} */
    const session = {
      dir,
      file: path.join(dir, 'body'),
      size: meta.size,
      received: meta.received,
      result: meta.result,
      timer: setTimeout(() => dropSession(id), CHUNK_IDLE_MS),
      writing: Promise.resolve(),
    };
    session.timer.unref?.();
    chunkSessions.set(id, session);
    return session;
  } catch {
    return;
  }
}

/**
 * @param {string} id
 * @returns {Promise<{ received: number, size: number } | { file: unknown } | undefined>}
 */
async function chunkStatus(id) {
  const session = await loadSession(id);
  if (!session) return;
  touchSession(id, session);
  if (session.result) return { file: session.result };
  return { received: session.received, size: session.size };
}

/**
 * @param {string} id
 * @param {unknown} file
 */
async function finishSession(id, file) {
  const session = chunkSessions.get(id);
  if (!session) return;
  session.result = file;
  await saveMeta(session);
  await rm(session.file, { force: true });
  touchSession(id, session);
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {number} limit
 */
async function readChunk(req, limit) {
  /** @type {Buffer[]} */
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit)
      throw new ContentError(`檔案超過 ${limit / 1024 / 1024} MB 上限`, 413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * A normal upload is the request itself. A chunked upload (`upload`,
 * `offset`, `size`) is written to a temp file and handed on when complete.
 *
 * @param {import('node:http').IncomingMessage} req
 * @param {URLSearchParams} params
 * @returns {Promise<{ pending: true, received: number } | { result: unknown } | { id?: string, req: import('node:http').IncomingMessage | import('node:fs').ReadStream }>}
 */
async function assembleChunk(req, params) {
  const id = params.get('upload');
  if (!id) return { req };
  if (!CHUNK_ID.test(id)) throw new ContentError('上傳識別無效');
  const offsetText = params.get('offset');
  const sizeText = params.get('size');
  if (
    offsetText == null ||
    sizeText == null ||
    !/^\d+$/.test(offsetText) ||
    !/^\d+$/.test(sizeText)
  )
    throw new ContentError('上傳分段無效');
  const offset = Number(offsetText);
  const size = Number(sizeText);
  if (size < 1) throw new ContentError('檔案是空的', 400);
  const extension = path.extname(params.get('name') || '').toLowerCase();
  const limit = TRANSCODE_EXTENSIONS.has(extension)
    ? MAX_VIDEO_BYTES
    : MAX_FILE_BYTES;
  if (size > limit)
    throw new ContentError(`檔案超過 ${limit / 1024 / 1024} MB 上限`, 413);

  const bytes = await readChunk(req, Math.min(limit, MAX_CHUNK_BYTES));
  if (!bytes.length) throw new ContentError('檔案是空的', 400);
  if (offset + bytes.length > size)
    throw new ContentError('上傳分段超出檔案大小');

  let session = await loadSession(id);
  if (session?.result) return { result: { file: session.result } };
  if (!session) {
    if (offset !== 0) throw new ContentError('上傳分段順序不對');
    const dir = sessionDir(id);
    await mkdir(dir, { recursive: true });
    session = {
      dir,
      file: path.join(dir, 'body'),
      size,
      received: 0,
      timer: setTimeout(() => dropSession(id), CHUNK_IDLE_MS),
      writing: Promise.resolve(),
    };
    session.timer.unref?.();
    chunkSessions.set(id, session);
  }
  if (session.size !== size) throw new ContentError('上傳分段大小不符');

  const current = session;
  const write = current.writing.then(async () => {
    if (chunkSessions.get(id) !== current)
      throw new ContentError('上傳分段已失效');
    if (current.result) return;
    // A retry of bytes already stored: keep going from `received`.
    if (offset + bytes.length <= current.received) return;
    if (current.received !== offset) throw new ContentError('上傳分段順序不對');
    const handle = await open(current.file, offset === 0 ? 'w' : 'r+');
    try {
      await handle.write(bytes, 0, bytes.length, offset);
    } finally {
      await handle.close();
    }
    current.received += bytes.length;
    await saveMeta(current);
  });
  current.writing = write.then(
    () => {},
    () => {}
  );
  await write;
  touchSession(id, current);

  if (current.result) return { result: { file: current.result } };
  if (current.received < size)
    return { pending: true, received: current.received };
  return { id, req: createReadStream(current.file) };
}

/**
 * Attachment uploads: offline-queued attachments checked by digest, any
 * attachment sent as the raw body, and images sent as base64 JSON.
 *
 * @param {Pick<RouteServices, 'store' | 'BLOG_DIR' | 'uploadFile' | 'uploadImage' | 'withSource' | 'getRequestBody' | 'sendJson'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createUploadRoutes({
  store,
  BLOG_DIR,
  uploadFile,
  uploadImage,
  withSource,
  getRequestBody,
  sendJson,
}) {
  return [
    {
      method: 'POST',
      path: '/api/cms/upload/offline',
      handler: async ({ req, res, url }) => {
        const id = url.searchParams.get('id');
        const digest = url.searchParams.get('digest');
        const extension = path
          .extname(url.searchParams.get('name') || '')
          .toLowerCase();
        if (
          !id ||
          id.length > 512 ||
          [...id].some((char) => char.charCodeAt(0) < 32) ||
          !/^[a-f0-9]{64}$/.test(digest || '')
        )
          throw new ContentError('Invalid offline attachment identity');
        // Older notes have ids like `legacy:folder/page`: their attachments
        // go in a folder named by the id's hash (offline-photos.ts agrees).
        const folder = /^[a-zA-Z0-9_-]{1,128}$/.test(id)
          ? id
          : `p${createHash('sha256').update(id).digest('hex').slice(0, 40)}`;
        if (!ATTACHMENT_EXTENSIONS.has(extension))
          throw new ContentError(
            '不支援此附件類型；本機檔案仍保留，可下載備份或移除待傳參照。',
            415
          );
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 20 * 1024 * 1024)
            throw new ContentError('離線附件超過 20 MiB 上限', 413);
          chunks.push(chunk);
        }
        const bytes = Buffer.concat(chunks);
        if (
          !size ||
          createHash('sha256').update(bytes).digest('hex') !== digest
        )
          throw new ContentError('附件內容雜湊不符，未寫入。', 409);
        const file = await withSource(async () => {
          const matches = (await store.list()).filter((page) => page.id === id);
          if (!matches.length)
            throw new ContentError(
              '找不到附件所屬的筆記，未寫入附件；請保留本機佇列。',
              404
            );
          if (matches.length !== 1)
            throw new ContentError(
              '無法唯一核對附件所屬筆記，請保留本機佇列。',
              409
            );
          const check = async () => {
            const page = await store.read(matches[0].path);
            if (
              page.id !== id ||
              page.workspaceId !== url.searchParams.get('workspaceId') ||
              page.frontmatter.deletedAt ||
              page.frontmatter.locked
            )
              throw new ContentError(
                '來源已移動、回收或鎖定，未確認附件；本機檔案仍保留。',
                409
              );
          };
          await check();
          // `id` passed the identity pattern above.
          const directory = path.join(BLOG_DIR, '_offline', folder);
          const name = `${digest}${extension}`;
          await writeAttachment(BLOG_DIR, directory, name, bytes, {
            deduplicate: true,
            beforePublish: check,
          });
          await check();
          return {
            page: id,
            digest,
            size,
            url: `/blog/_offline/${folder}/${name}`,
          };
        });
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, { file });
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/upload/file',
      handler: async ({ res, url }) => {
        const id = url.searchParams.get('upload');
        if (!id) return PASS;
        if (!CHUNK_ID.test(id)) throw new ContentError('上傳識別無效');
        const status = await chunkStatus(id);
        if (!status) throw new ContentError('找不到這次上傳', 404);
        sendJson(res, 200, status);
      },
    },
    {
      method: 'POST',
      path: '/api/cms/upload/file',
      handler: async ({ req, res, url }) => {
        const assembled = await assembleChunk(req, url.searchParams);
        if ('pending' in assembled) {
          sendJson(res, 200, {
            pending: true,
            received: assembled.received,
          });
          return;
        }
        if ('result' in assembled) {
          sendJson(res, 200, assembled.result);
          return;
        }
        const file = await uploadFile(
          /** @type {import('node:http').IncomingMessage} */ (assembled.req),
          Object.fromEntries(url.searchParams)
        );
        if (assembled.id) await finishSession(assembled.id, file);
        sendJson(res, 200, { file });
      },
    },
    {
      method: 'POST',
      path: '/api/cms/upload',
      handler: async ({ req, res }) => {
        const body = await getRequestBody(req);
        const payload = parseJsonObject(body, { empty: '{}' });
        sendJson(res, 200, {
          image: await withSource(() => uploadImage(payload)),
        });
        return;
      },
    },
  ];
}
