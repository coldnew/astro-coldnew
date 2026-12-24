// @ts-check

import { once } from 'node:events';
import { createReadStream } from 'node:fs';
import { lstat, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { Zip, ZipPassThrough, zipSync } from 'fflate';
import { ContentError } from './content-errors.mjs';
import { localReference, noteReferences } from './note-references.mjs';

/** @import { ContentStore } from './note-types' */

const MAX_EXPORT_BYTES = 2 * 1024 * 1024 * 1024;

/** Export original source, including unknown frontmatter and MDX. */
/** @param {{ store: ContentStore, root: string, workspaceId: string, pageId?: string, format: string, stream?: boolean }} options */
export async function exportNotes({
  store,
  root,
  workspaceId,
  pageId,
  format,
  stream = false,
}) {
  if (!['zip', 'mdx'].includes(format))
    throw new ContentError('不支援的匯出格式', 400);
  if (format === 'mdx' && !pageId)
    throw new ContentError('MDX 匯出需要指定頁面', 400);
  const live = (await store.list()).filter(
    (page) => page.workspaceId === workspaceId && !page.deletedAt
  );
  const pages = pageId ? live.filter((page) => page.id === pageId) : live;
  if (pageId && pages.length !== 1)
    throw new ContentError('找不到這篇筆記', 404);
  // A page's zip carries its subtree: child pages, theirs, and so on.
  if (pageId && format === 'zip')
    for (let i = 0; i < pages.length; i++)
      for (const child of live)
        if (child.parentId === pages[i].id && !pages.includes(child))
          pages.push(child);
  if (!pages.length) throw new ContentError('工作區沒有可匯出的頁面', 404);

  /** @type {Map<string, Buffer | string>} */
  const files = new Map();
  let total = 0;
  /** @param {string} relative */
  const safePath = async (relative) => {
    if (
      typeof relative !== 'string' ||
      !relative ||
      relative.includes('\\') ||
      relative
        .split('/')
        .some(
          (part) =>
            !part || part === '.' || part === '..' || part.startsWith('.')
        )
    )
      return null;
    let current = path.resolve(root);
    for (const part of relative.split('/')) {
      current = path.join(current, part);
      let info;
      try {
        info = await lstat(current);
      } catch (error) {
        if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
          return null;
        throw error;
      }
      if (info.isSymbolicLink() || (!info.isDirectory() && !info.isFile()))
        return null;
    }
    return current;
  };
  /** @param {string} relative */
  const addFile = async (relative) => {
    if (files.has(relative)) return;
    const file = await safePath(relative);
    if (!file || !(await lstat(file)).isFile()) return;
    const size = (await lstat(file)).size;
    if (total + size > MAX_EXPORT_BYTES)
      throw new ContentError('匯出資料超過 2 GB，請分頁匯出', 413);
    total += size;
    files.set(
      relative,
      stream && format === 'zip' ? file : await readFile(file)
    );
  };
  /** @param {string} relative */
  const addDirectory = async (relative) => {
    const directory = await safePath(relative);
    if (!directory || !(await lstat(directory)).isDirectory()) return;
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
      const child = `${relative}/${entry.name}`;
      if (entry.isDirectory()) await addDirectory(child);
      else if (entry.isFile()) await addFile(child);
    }
  };
  for (const summary of pages) {
    const page = await store.read(summary.path);
    if (page.id !== summary.id || page.workspaceId !== workspaceId)
      throw new ContentError('筆記已變更，請重新匯出', 409);
    await addFile(page.path);
    if (format === 'mdx') continue;
    const extension = path.posix.extname(page.path);
    const base = page.path.slice(0, -extension.length);
    if (path.posix.basename(base) !== 'index') await addDirectory(base);
    /** @type {string[]} */
    let references = [];
    try {
      references = noteReferences(
        page.markdown,
        extension === '.md' ? 'md' : 'mdx'
      ).references;
    } catch {
      // Unsupported MDX stays byte-for-byte intact; colocated assets still export.
    }
    for (const value of references) {
      const reference = localReference(value, page.path);
      if (reference && !/\.mdx?$/i.test(reference.target))
        await addFile(reference.target);
    }
  }
  if (format === 'mdx')
    return {
      bytes: /** @type {Buffer} */ (files.get(pages[0].path)),
      name: path.posix.basename(pages[0].path),
      contentType: 'text/plain; charset=utf-8',
    };
  if (stream)
    return {
      stream: (/** @type {import('node:http').ServerResponse} */ res) =>
        streamZip(/** @type {Map<string, string>} */ (files), res),
      name: pageId ? 'page-export.zip' : `workspace-${workspaceId}.zip`,
      contentType: 'application/zip',
    };
  /** @type {import('fflate').Zippable} */
  const entries = Object.fromEntries(
    /** @type {Map<string, Buffer>} */ (files)
  );
  return {
    bytes: Buffer.from(zipSync(entries, { level: 0 })),
    name: pageId ? 'page-export.zip' : `workspace-${workspaceId}.zip`,
    contentType: 'application/zip',
  };
}

/** @param {Map<string, string>} files @param {import('node:http').ServerResponse} res */
async function streamZip(files, res) {
  let blocked = false;
  /** @type {(value: void) => void} */
  let finish;
  /** @type {(reason: Error) => void} */
  let fail;
  const done = new Promise((resolve, reject) => {
    finish = resolve;
    fail = reject;
  });
  const archive = new Zip((error, data, final) => {
    if (error) return fail(error);
    if (data.length && !res.write(data)) blocked = true;
    if (final) {
      res.end();
      finish();
    }
  });
  try {
    for (const [name, file] of files) {
      const entry = new ZipPassThrough(name);
      archive.add(entry);
      for await (const chunk of createReadStream(file)) {
        if (res.destroyed) throw new Error('匯出連線已中斷');
        entry.push(chunk);
        if (blocked) {
          blocked = false;
          await once(res, 'drain');
        }
      }
      entry.push(new Uint8Array(0), true);
    }
    archive.end();
    await done;
  } catch (error) {
    archive.terminate();
    throw error;
  }
}
