// @ts-check
import { createHash, randomUUID } from 'node:crypto';
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';
import { ContentError } from './content-errors.mjs';

/** Edits closer together than this share one checkpoint. */
export const CHECKPOINT_WINDOW_MS = 10 * 60 * 1000;
const KEEP = 100;
const VERSION = /^\d{8}T\d{9}Z(?:-[a-f0-9]{8})?\.mdx$/;

const pageDir = (/** @type {string} */ root, /** @type {unknown} */ pageId) =>
  path.join(
    root,
    createHash('sha256').update(String(pageId)).digest('hex').slice(0, 32)
  );
const stamp = (/** @type {Date} */ date) =>
  date.toISOString().replace(/[-:.]/g, '');
const parseStamp = (/** @type {string} */ name) => {
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(\d{3})Z/.exec(
    name
  );
  return match
    ? `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}.${match[7]}Z`
    : '';
};

/**
 * Private page history: full MDX files under `workspace/history/`, never in
 * Git or the public build. A checkpoint keeps the state *before* a save.
 *
 * @param {string} root
 * @param {{ now?: () => Date, windowMs?: number }} [options]
 */
export function createNoteHistory(
  root,
  { now = () => new Date(), windowMs = CHECKPOINT_WINDOW_MS } = {}
) {
  /** @param {unknown} pageId */
  async function names(pageId) {
    try {
      return (await readdir(pageDir(root, pageId)))
        .filter((name) => VERSION.test(name))
        .sort()
        .reverse();
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
        return [];
      throw error;
    }
  }
  /**
   * Saves `raw` unless a checkpoint was taken within the window (or forced).
   *
   * @param {unknown} pageId
   * @param {string} raw
   * @param {{ force?: boolean }} [options]
   * @returns {Promise<string | null>} the new version id, or null when none was taken
   */
  async function checkpoint(pageId, raw, { force = false } = {}) {
    const dir = pageDir(root, pageId);
    const existing = await names(pageId);
    const latest = existing[0];
    if (latest) {
      const latestTime = Date.parse(parseStamp(latest));
      const sameContent =
        (await readFile(path.join(dir, latest), 'utf8')) === raw;
      if (sameContent) return null;
      if (!force && now().getTime() - latestTime < windowMs) return null;
    }
    await mkdir(dir, { recursive: true });
    const name = `${stamp(now())}-${randomUUID().slice(0, 8)}.mdx`;
    const temp = path.join(dir, `.${name}.tmp`);
    await writeFile(temp, raw, { flag: 'wx' });
    await rename(temp, path.join(dir, name));
    for (const old of [name, ...existing].slice(KEEP))
      await rm(path.join(dir, old), { force: true });
    return name;
  }
  /** @param {unknown} pageId */
  async function list(pageId) {
    const dir = pageDir(root, pageId);
    return Promise.all(
      (await names(pageId)).map(async (id) => {
        const raw = await readFile(path.join(dir, id), 'utf8');
        const parsed = matter(raw);
        return {
          id,
          savedAt: parseStamp(id),
          title: typeof parsed.data.title === 'string' ? parsed.data.title : '',
          size: (await stat(path.join(dir, id))).size,
        };
      })
    );
  }
  /**
   * @param {unknown} pageId
   * @param {unknown} id
   */
  async function read(pageId, id) {
    if (typeof id !== 'string' || !VERSION.test(id))
      throw new ContentError('Invalid version', 400);
    let raw;
    try {
      raw = await readFile(path.join(pageDir(root, pageId), id), 'utf8');
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
        throw new ContentError('Version not found', 404);
      throw error;
    }
    const parsed = matter(raw);
    return {
      id,
      savedAt: parseStamp(id),
      frontmatter: parsed.data,
      markdown: parsed.content,
    };
  }
  return { checkpoint, list, read };
}
