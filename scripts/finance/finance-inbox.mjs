// @ts-check
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { atomicJson } from '../content/atomic-json.mjs';
import { ContentError } from '../content/content-store.mjs';
import {
  isQuestion,
  parseTransactions,
  readReceipt,
} from './finance-parse.mjs';

/**
 * FIN-AI04: 「今天買了什麼」 handed over and left: the server keeps each
 * sentence or receipt photo and reads it with the local finance model in
 * the background, one at a time, so the phone can close straight away.
 * The results wait as drafts; nothing reaches the ledger until they are
 * confirmed in the app. Kept in `dir` (inbox.json and the photos), apart
 * from the ledger.
 *
 * @typedef {{ kind: string, amount: string, date: string, payee: string, category: string, accountId: string, toAccountId: string, memo: string, uncertain: string[] }} InboxDraft
 * @typedef {{
 *   id: string, workspace: string, text: string, photo: boolean, name: string,
 *   today: string, defaultAccountId: string, createdAt: string,
 *   status: 'queued' | 'working' | 'ready' | 'failed',
 *   drafts: InboxDraft[], error: string, attempts: number, triedAt: string,
 *   log?: InboxAttempt[]
 * }} InboxItem
 * @typedef {{ at: string, ms: number, error: string, reply: string }} InboxAttempt
 *   One reading: when, how long, what went wrong, and the model's own reply.
 * @typedef {Parameters<typeof parseTransactions>[0]} Generate
 */

/** Automatic tries before an item waits for 重試. */
export const MAX_ATTEMPTS = 3;
const MAX_TEXT = 500;
const MAX_PHOTO = 4 * 1024 * 1024;
const MAX_ITEMS = 200;

/**
 * @param {{
 *   dir: string,
 *   generate: Generate,
 *   context: (workspace: string) => Promise<{ accounts: { id: string, name: string }[], categories: { path: string, kind: string }[] }>,
 *   limits?: () => Promise<{ attempts: number, delay: number }>,
 * }} options
 */
export function createFinanceInbox({
  dir,
  generate,
  context,
  // Tries per item and milliseconds between them (設定 → AI → 理財 AI).
  limits = async () => ({ attempts: MAX_ATTEMPTS, delay: 60_000 }),
}) {
  const file = path.join(dir, 'inbox.json');
  const photoFile = (/** @type {string} */ id) => path.join(dir, `${id}.jpg`);
  /** @type {InboxItem[] | undefined} */
  let items;
  let writes = Promise.resolve();
  let running = false;
  /** @type {NodeJS.Timeout | undefined} */
  let timer;

  const load = async () => {
    if (items) return items;
    try {
      const data = JSON.parse(await readFile(file, 'utf8'));
      items = Array.isArray(data?.items) ? data.items : [];
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT')
        throw error;
      items = [];
    }
    // A restart in the middle of an item: read it again.
    for (const item of /** @type {InboxItem[]} */ (items))
      if (item.status === 'working') item.status = 'queued';
    return /** @type {InboxItem[]} */ (items);
  };
  const save = () => {
    const snapshot = { version: 1, items };
    writes = writes.then(() => atomicJson(file, snapshot));
    return writes;
  };
  /** @param {InboxItem} item */
  const view = ({
    id,
    text,
    photo,
    today,
    createdAt,
    status,
    drafts,
    error,
    attempts,
    log = [],
  }) => ({
    id,
    text,
    photo,
    today,
    createdAt,
    status,
    drafts,
    error,
    attempts,
    log,
  });
  /**
   * @param {InboxItem} item
   * @param {{ attempts: number, delay: number }} limit
   */
  const due = (item, limit) =>
    item.status === 'queued' ||
    (item.status === 'failed' &&
      item.attempts < limit.attempts &&
      Date.now() - Date.parse(item.triedAt) >= limit.delay);

  /** Reads queued items one after another; failed ones again later. */
  async function work() {
    if (running) return;
    running = true;
    try {
      const list = await load();
      const limit = await limits();
      const next = () => list.find((item) => due(item, limit));
      for (let item = next(); item; item = next()) {
        item.status = 'working';
        item.attempts++;
        item.triedAt = new Date().toISOString();
        await save();
        const started = Date.now();
        let reply = '';
        /** @type {Generate} */
        const recorded = async (request, signal) => {
          const result = await generate(request, signal);
          reply = String(result.text ?? '');
          return result;
        };
        try {
          const { accounts, categories } = await context(item.workspace);
          const payload = {
            today: item.today,
            accounts,
            categories,
            defaultAccountId: item.defaultAccountId,
          };
          const result = item.photo
            ? await readReceipt(recorded, {
                ...payload,
                image: `data:image/jpeg;base64,${(await readFile(photoFile(item.id))).toString('base64')}`,
              })
            : await parseTransactions(recorded, {
                ...payload,
                text: item.text,
              });
          item.drafts = /** @type {InboxDraft[]} */ (
            'drafts' in result ? result.drafts : []
          );
          item.status = 'ready';
          item.error = item.drafts.length
            ? ''
            : item.photo
              ? '這張照片裡沒有讀到交易'
              : '這句話裡沒有找到交易';
        } catch (error) {
          item.status = 'failed';
          item.error =
            error instanceof Error ? error.message : '整理失敗，請稍後重試';
        }
        // The last few readings, to see why one failed.
        item.log = [
          ...(item.log ?? []),
          {
            at: item.triedAt,
            ms: Date.now() - started,
            error: item.status === 'failed' ? item.error : '',
            reply: reply.slice(0, 4000),
          },
        ].slice(-5);
        await save();
      }
      if (
        list.some(
          (item) => item.status === 'failed' && item.attempts < limit.attempts
        )
      ) {
        clearTimeout(timer);
        timer = setTimeout(() => void work(), limit.delay);
        timer.unref?.();
      }
    } finally {
      running = false;
    }
  }

  return {
    /** Starts on queued items left from before a restart. */
    resume: () => work().catch(() => {}),
    /** For tests: waits until the queue is idle. */
    async idle() {
      while (running) await new Promise((resolve) => setTimeout(resolve, 10));
      await writes;
    },
    /**
     * Keeps a sentence or a receipt photo (a JPEG data URL) to read later.
     * A question is not kept: it wants an answer now.
     *
     * @param {string} workspace
     * @param {Record<string, unknown>} payload
     */
    async add(workspace, payload) {
      const text = typeof payload.text === 'string' ? payload.text.trim() : '';
      const image = typeof payload.image === 'string' ? payload.image : '';
      if (!text === !image)
        throw new ContentError('請輸入一句話或附一張照片', 400);
      if (text.length > MAX_TEXT)
        throw new ContentError('一句話最多 500 字', 400);
      if (text && isQuestion(text)) return { question: true };
      const today = String(payload.today ?? '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(today))
        throw new ContentError('日期無效', 400);
      /** @type {Buffer | undefined} */
      let bytes;
      if (image) {
        const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(image);
        bytes = match ? Buffer.from(match[1], 'base64') : undefined;
        if (
          !bytes?.length ||
          bytes.length > MAX_PHOTO ||
          bytes[0] !== 0xff ||
          bytes[1] !== 0xd8
        )
          throw new ContentError('照片必須是 4 MB 以內的 JPEG', 400);
      }
      const list = await load();
      // A resend after being offline: the same client id is the same item.
      const clientId = String(payload.id ?? '');
      const sent = list.find(
        (row) => clientId && row.id === clientId && row.workspace === workspace
      );
      if (sent) return { item: view(sent) };
      if (list.length >= MAX_ITEMS)
        throw new ContentError('待確認的項目太多，請先處理一些', 409);
      /** @type {InboxItem} */
      const item = {
        id: /^[0-9a-f-]{36}$/i.test(clientId) ? clientId : randomUUID(),
        workspace,
        text,
        photo: Boolean(bytes),
        // The photo's own file name, kept for its receipt.
        name: bytes
          ? String(payload.name ?? '')
              .trim()
              .slice(0, 200) || '收據.jpg'
          : '',
        today,
        defaultAccountId: String(payload.defaultAccountId ?? '').slice(0, 80),
        createdAt: new Date().toISOString(),
        status: 'queued',
        drafts: [],
        error: '',
        attempts: 0,
        triedAt: '',
      };
      if (bytes) {
        await mkdir(dir, { recursive: true });
        await writeFile(photoFile(item.id), bytes, { mode: 0o600 });
      }
      list.push(item);
      await save();
      void work().catch(() => {});
      return { item: view(item) };
    },
    /** @param {string} workspace */
    async list(workspace) {
      return {
        items: (await load())
          .filter((item) => item.workspace === workspace)
          .map(view),
      };
    },
    /** @param {string} workspace @param {unknown} id */
    async find(workspace, id) {
      const item = (await load()).find(
        (row) => row.id === id && row.workspace === workspace
      );
      if (!item) throw new ContentError('找不到這個待確認項目', 404);
      return item;
    },
    /** @param {string} workspace @param {unknown} id */
    async photo(workspace, id) {
      const item = await this.find(workspace, id);
      if (!item.photo) throw new ContentError('這個項目沒有照片', 404);
      return readFile(photoFile(item.id));
    },
    /** Reads a failed item again now. @param {string} workspace @param {unknown} id */
    async retry(workspace, id) {
      const item = await this.find(workspace, id);
      if (item.status !== 'failed')
        throw new ContentError('這個項目不需要重試', 409);
      item.status = 'queued';
      item.attempts = 0;
      await save();
      void work().catch(() => {});
      return { item: view(item) };
    },
    /** Done with (confirmed or discarded). @param {string} workspace @param {unknown} id */
    async remove(workspace, id) {
      // Already gone is done: an offline device may send a removal twice.
      const list = await load();
      const item = list.find(
        (row) => row.id === id && row.workspace === workspace
      );
      if (!item) return { ok: true };
      if (item.status === 'working')
        throw new ContentError('AI 正在整理這一項，請稍候', 409);
      list.splice(list.indexOf(item), 1);
      await save();
      if (item.photo) await rm(photoFile(item.id), { force: true });
      return { ok: true };
    },
  };
}
