// @ts-check
import { readdir, readFile, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { atomicJson } from './atomic-json.mjs';
import { ContentError } from './content-errors.mjs';

/**
 * Files fetched for cards (X posts, GitHub repos, bookmarks) are stored
 * once by content hash under pages/_twitter, _github and _bookmarks, and
 * shared by every card that shows them. Deleting a card leaves its files,
 * so undo, version history, trash and published snapshots keep working.
 *
 * This removes a file only when nothing in the workspace has referred to
 * it for a whole grace period (30 days by default): notes, trash, version
 * history, backups, chats and publications all count. A file that is used
 * again in the meantime is kept. The check runs again, under the source
 * lock, right before anything is deleted.
 */
export const CARD_FOLDERS = ['_twitter', '_github', '_bookmarks'];
const ASSET = /^[a-f0-9]{64}\.(?:webp|mp4)$/;
const REFERENCE = /_(twitter|github|bookmarks)\/([a-f0-9]{64}\.(?:webp|mp4))/g;
/** Only text can refer to a file; the card files themselves are skipped. */
const TEXT = /\.(?:mdx?|json|jsonl|html?|txt|ya?ml)$/i;
const DAY = 24 * 60 * 60 * 1000;
export const GRACE_DAYS = [7, 30, 90];

/**
 * @typedef {{ path: string, bytes: number }} CardFile
 * @typedef {{
 *   enabled: boolean,
 *   graceDays: number,
 *   unused: Record<string, number>,
 *   lastSweep: number | null,
 *   lastRemoved: CardFile[],
 * }} CardCacheState
 */

/**
 * @param {{
 *   root: string,
 *   pagesDir?: string,
 *   withSource?: <T>(operation: () => Promise<T>) => Promise<T>,
 *   now?: () => number,
 * }} options
 */
export function createCardCache({
  root,
  pagesDir = path.join(root, 'pages'),
  withSource = (operation) => operation(),
  now = () => Date.now(),
}) {
  const file = path.join(root, 'card-cache.json');
  /** @type {ReturnType<typeof sweep> | null} */
  let running = null;

  /** @returns {Promise<CardCacheState>} */
  async function readState() {
    try {
      const value = JSON.parse(await readFile(file, 'utf8'));
      return {
        enabled: value.enabled !== false,
        graceDays: GRACE_DAYS.includes(value.graceDays) ? value.graceDays : 30,
        unused:
          value.unused && typeof value.unused === 'object' ? value.unused : {},
        lastSweep: typeof value.lastSweep === 'number' ? value.lastSweep : null,
        lastRemoved: Array.isArray(value.lastRemoved) ? value.lastRemoved : [],
      };
    } catch (error) {
      if (
        /** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT' &&
        !(error instanceof SyntaxError)
      )
        throw error;
      return {
        enabled: true,
        graceDays: 30,
        unused: {},
        lastSweep: null,
        lastRemoved: [],
      };
    }
  }

  /** Every stored card file with its size. */
  async function stored() {
    /** @type {CardFile[]} */
    const files = [];
    for (const folder of CARD_FOLDERS) {
      /** @type {string[]} */
      let names = [];
      try {
        names = await readdir(path.join(pagesDir, folder));
      } catch (error) {
        if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT')
          throw error;
      }
      for (const name of names)
        if (ASSET.test(name)) {
          const info = await stat(path.join(pagesDir, folder, name));
          if (info.isFile())
            files.push({ path: `${folder}/${name}`, bytes: info.size });
        }
    }
    return files;
  }

  /** Card files named anywhere in the workspace's text. */
  async function referenced() {
    const found = new Set();
    /** @param {string} directory */
    const walk = async (directory) => {
      let entries;
      try {
        entries = await readdir(directory, { withFileTypes: true });
      } catch (error) {
        if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
          return;
        throw error;
      }
      for (const entry of entries) {
        const full = path.join(directory, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === '.git' || entry.name === 'node_modules') continue;
          if (
            path.dirname(full) === pagesDir &&
            CARD_FOLDERS.includes(entry.name)
          )
            continue;
          await walk(full);
        } else if (
          entry.isFile() &&
          TEXT.test(entry.name) &&
          // Its own record names unused files; that is not a use.
          full !== file
        ) {
          const text = await readFile(full, 'utf8').catch(() => '');
          for (const match of text.matchAll(REFERENCE))
            found.add(`_${match[1]}/${match[2]}`);
        }
      }
    };
    await walk(root);
    return found;
  }

  /** What is stored, what is unused and when it would be removed. */
  /** @param {CardCacheState | null} [state] */
  async function report(state = null) {
    const current = state ?? (await readState());
    const [files, used] = await Promise.all([stored(), referenced()]);
    const unused = files
      .filter((item) => !used.has(item.path))
      .map((item) => {
        const since = current.unused[item.path] ?? null;
        return {
          ...item,
          since,
          removeAt: since === null ? null : since + current.graceDays * DAY,
        };
      })
      .sort((a, b) => (a.removeAt ?? Infinity) - (b.removeAt ?? Infinity));
    return {
      enabled: current.enabled,
      graceDays: current.graceDays,
      lastSweep: current.lastSweep,
      lastRemoved: current.lastRemoved,
      files: files.length,
      bytes: files.reduce((sum, item) => sum + item.bytes, 0),
      unused,
      unusedBytes: unused.reduce((sum, item) => sum + item.bytes, 0),
    };
  }

  /**
   * Notes which files are unused since when, and removes those unused for
   * the whole grace period when cleaning is on. With cleaning off (or
   * `remove: false`) it only keeps the record, so turning it back on
   * counts from when each file stopped being used.
   *
   * @returns {Promise<{ removed: CardFile[], report: Awaited<ReturnType<typeof report>> }>}
   */
  async function sweep({ remove = true } = {}) {
    if (running) return running;
    running = (async () => {
      try {
        return await withSource(async () => {
          const state = await readState();
          const [files, used] = await Promise.all([stored(), referenced()]);
          const time = now();
          /** @type {Record<string, number>} */
          const unused = {};
          /** @type {CardFile[]} */
          const removed = [];
          for (const item of files) {
            if (used.has(item.path)) continue;
            const since = state.unused[item.path] ?? time;
            if (
              remove &&
              state.enabled &&
              time - since >= state.graceDays * DAY
            ) {
              await unlink(path.join(pagesDir, item.path)).catch((error) => {
                if (error.code !== 'ENOENT') throw error;
              });
              removed.push({ path: item.path, bytes: item.bytes });
            } else unused[item.path] = since;
          }
          const next = {
            enabled: state.enabled,
            graceDays: state.graceDays,
            unused,
            lastSweep: time,
            lastRemoved: removed.length ? removed : state.lastRemoved,
          };
          await atomicJson(file, next);
          return { removed, report: await report(next) };
        });
      } finally {
        running = null;
      }
    })();
    return running;
  }

  /** @param {Record<string, any> | null | undefined} payload request body */
  async function configure(payload) {
    const enabled =
      payload?.enabled === undefined ? undefined : payload.enabled === true;
    const graceDays = payload?.graceDays;
    if (graceDays !== undefined && !GRACE_DAYS.includes(graceDays))
      throw new ContentError('保留天數只能是 7、30 或 90 天');
    return withSource(async () => {
      const state = await readState();
      const next = {
        ...state,
        ...(enabled === undefined ? {} : { enabled }),
        ...(graceDays === undefined ? {} : { graceDays }),
      };
      await atomicJson(file, next);
      return report(next);
    });
  }

  /** At start (after a minute) and then daily. */
  function schedule({ firstDelay = 60 * 1000, every = DAY } = {}) {
    const run = () =>
      sweep().catch((error) =>
        console.error('[card-cache] sweep failed:', error.message)
      );
    const first = setTimeout(run, firstDelay);
    const daily = setInterval(run, every);
    first.unref?.();
    daily.unref?.();
    return () => {
      clearTimeout(first);
      clearInterval(daily);
    };
  }

  return { report, sweep, configure, schedule };
}
