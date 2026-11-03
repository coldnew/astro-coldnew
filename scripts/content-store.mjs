import { createHash, randomUUID } from 'node:crypto';
import {
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';
import { isPublicData } from './content-policy.mjs';

export class ContentError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
const revision = (raw) => createHash('sha256').update(raw).digest('hex');
const slugify = (value) =>
  String(value)
    .trim()
    .toLowerCase()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '-')
    .replace(/^\.+/, '') || 'untitled';

export function createContentStore(root) {
  root = path.resolve(root);
  let writes = Promise.resolve();
  const serial = (operation) => {
    const result = writes.then(operation);
    writes = result.catch(() => {});
    return result;
  };
  async function resolve(value) {
    root = await realpath(root);
    if (
      typeof value !== 'string' ||
      !/\.mdx?$/.test(value) ||
      value.includes('\0') ||
      value.includes('\\')
    )
      throw new ContentError('Invalid document path');
    const full = path.resolve(root, value);
    if (
      !full.startsWith(`${root}${path.sep}`) ||
      value.split('/').some((part) => part.startsWith('.'))
    )
      throw new ContentError('Invalid document path');
    // Refuse symlinks anywhere along the path, including the file itself.
    let current = root;
    for (const part of path.relative(root, full).split(path.sep)) {
      current = path.join(current, part);
      try {
        if ((await realpath(current)) !== current)
          throw new ContentError('Symlink paths are not editable');
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
    return full;
  }
  async function read(value) {
    const full = await resolve(value);
    let raw;
    try {
      raw = await readFile(full, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT')
        throw new ContentError('Document not found', 404);
      throw error;
    }
    const parsed = matter(raw);
    const routeId = value.replace(/\.mdx?$/, '');
    return {
      path: value,
      id: parsed.data.id || `legacy:${routeId}`,
      routeId,
      frontmatter: parsed.data,
      markdown: parsed.content,
      revision: revision(raw),
      previewUrl: `/blog/${routeId.toLowerCase()}/`,
    };
  }
  async function list() {
    root = await realpath(root);
    const posts = [];
    async function walk(dir, prefix = '') {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue;
        const value = `${prefix}${entry.name}`;
        if (entry.isDirectory())
          await walk(path.join(dir, entry.name), `${value}/`);
        else if (entry.isFile() && /\.mdx?$/.test(value)) {
          const post = await read(value);
          const data = post.frontmatter;
          posts.push({
            ...post,
            title: data.title || post.routeId,
            description: data.description || '',
            date: data.date ?? null,
            updatedDate: data.updatedDate ?? data.updated ?? null,
            published: isPublicData(data),
            tags: data.tags || [],
            category: data.category || '',
            parentId: data.parentId || '',
            order: data.order || 0,
            deletedAt: data.deletedAt || '',
            modifiedAt: (
              await stat(path.join(root, value))
            ).mtime.toISOString(),
          });
        }
      }
    }
    await walk(root);
    return posts;
  }
  async function saveInternal(payload) {
    const value =
      payload.path ||
      `${slugify(payload.frontmatter?.title || 'untitled')}.mdx`;
    const full = await resolve(value);
    let previous;
    try {
      previous = await read(value);
    } catch (error) {
      if (error.status !== 404) throw error;
    }
    if (previous && payload.revision !== previous.revision)
      throw new ContentError(
        'Document changed on disk. Reload before saving.',
        409
      );
    if (!previous && payload.revision)
      throw new ContentError('Document was removed on disk.', 409);
    const data = { ...previous?.frontmatter, ...payload.frontmatter };
    // Clearing fields is explicit; unknown fields survive edits.
    for (const [key, field] of Object.entries(data))
      if (field === '' || field == null) delete data[key];
    data.id = previous?.id || randomUUID();
    if (!previous && data.published === undefined) data.published = false;
    if (typeof data.title !== 'string' || !data.title.trim())
      throw new ContentError('Title is required');
    if (data.published !== undefined && typeof data.published !== 'boolean')
      throw new ContentError('published must be boolean');
    if (
      data.order !== undefined &&
      (typeof data.order !== 'number' || !Number.isFinite(data.order))
    )
      throw new ContentError('Invalid order');
    if (data.parentId) {
      const posts = await list();
      const byId = new Map(
        posts.filter((post) => !post.deletedAt).map((post) => [post.id, post])
      );
      let parent = data.parentId;
      const visited = new Set([data.id]);
      while (parent) {
        if (visited.has(parent))
          throw new ContentError('Page hierarchy cannot contain cycles');
        visited.add(parent);
        const page = byId.get(parent);
        if (!page) throw new ContentError('Parent page does not exist');
        parent = page.parentId;
      }
    }
    const raw = matter.stringify(
      payload.markdown ?? previous?.markdown ?? '',
      data
    );
    await mkdir(path.dirname(full), { recursive: true });
    const temp = path.join(
      path.dirname(full),
      `.${path.basename(full)}.${randomUUID()}.tmp`
    );
    try {
      await writeFile(temp, raw, { encoding: 'utf8', flag: 'wx' });
      // Recheck external changes after serialization and before replacement.
      if (
        previous &&
        revision(await readFile(full, 'utf8')) !== previous.revision
      )
        throw new ContentError('Document changed on disk.', 409);
      if (previous) await rename(temp, full);
      else {
        const { link } = await import('node:fs/promises');
        try {
          await link(temp, full);
        } catch (error) {
          if (error.code === 'EEXIST')
            throw new ContentError('Document already exists', 409);
          throw error;
        }
      }
    } finally {
      await unlink(temp).catch(() => {});
    }
    return read(value);
  }
  async function trash(payload, restore = false) {
    const post = await read(payload.path);
    if (payload.revision !== post.revision)
      throw new ContentError('Document changed on disk.', 409);
    const pages = await list();
    if (
      !restore &&
      pages.some((page) => !page.deletedAt && page.parentId === post.id)
    )
      throw new ContentError('Move child pages before deleting this page');
    const parentExists = pages.some(
      (page) => page.id === post.frontmatter.parentId && !page.deletedAt
    );
    return saveInternal({
      path: post.path,
      revision: post.revision,
      markdown: post.markdown,
      frontmatter: {
        deletedAt: restore ? null : new Date().toISOString(),
        published: false,
        parentId: parentExists ? post.frontmatter.parentId : null,
      },
    });
  }
  return {
    read,
    list,
    save: (payload) => serial(() => saveInternal(payload)),
    trash: (payload) => serial(() => trash(payload)),
    restore: (payload) => serial(() => trash(payload, true)),
  };
}
