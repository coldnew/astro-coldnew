// @ts-check
import { randomUUID } from 'node:crypto';
import {
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { ContentError } from './content-errors.mjs';

/**
 * Rendered diagrams waiting for the user (AI13b): a preview the inline AI
 * or a chat card shows until it is inserted into a note or expires. They
 * live next to pages/, never in a note's folder, so nothing is published.
 */
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * @param {{ dir: string, ttlMs?: number, max?: number, now?: () => number }} options
 */
export function createDiagramStore({
  dir,
  ttlMs = 7 * 24 * 60 * 60 * 1000,
  max = 50,
  now = () => Date.now(),
}) {
  async function sweep() {
    /** @type {string[]} */
    let names = [];
    try {
      names = await readdir(dir);
    } catch {
      return;
    }
    const items = [];
    for (const name of names) {
      if (!ID.test(name)) continue;
      try {
        items.push({ name, at: (await stat(path.join(dir, name))).mtimeMs });
      } catch {}
    }
    items.sort((a, b) => b.at - a.at);
    for (const [index, item] of items.entries())
      if (index >= max || now() - item.at > ttlMs)
        await rm(path.join(dir, item.name), { recursive: true, force: true });
  }
  /**
   * @param {{ html: string | Uint8Array, candidate: unknown, meta: Record<string, unknown> }} diagram
   */
  async function put({ html, candidate, meta }) {
    const id = randomUUID();
    const folder = path.join(dir, id);
    await mkdir(folder, { recursive: true });
    await writeFile(path.join(folder, 'diagram.html'), html);
    await writeFile(
      path.join(folder, 'candidate.json'),
      `${JSON.stringify(candidate, null, 2)}\n`
    );
    await writeFile(
      path.join(folder, 'meta.json'),
      `${JSON.stringify({ ...meta, id }, null, 2)}\n`
    );
    await sweep();
    return id;
  }
  /** @param {unknown} id */
  async function get(id) {
    if (typeof id !== 'string' || !ID.test(id))
      throw new ContentError('圖表預覽識別碼無效', 400);
    const folder = path.join(dir, id);
    try {
      return {
        meta: JSON.parse(
          await readFile(path.join(folder, 'meta.json'), 'utf8')
        ),
        html: await readFile(path.join(folder, 'diagram.html')),
        candidate: await readFile(path.join(folder, 'candidate.json')),
      };
    } catch {
      throw new ContentError('圖表預覽已過期，請重新產生', 404);
    }
  }
  return { put, get, sweep };
}
