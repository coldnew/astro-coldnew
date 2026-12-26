// @ts-check
/** @import { StoredPage } from '../content/note-types' */
import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { slug as githubSlug } from 'github-slugger';
import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import remarkStringify from 'remark-stringify';
import { unified } from 'unified';
import { localDay } from '../../src/lib/local-day.mjs';
import { hasUnresolvedOfflineReferences } from '../../src/lib/offline-attachment-refs.ts';
import { projectPublicAnnotations } from '../../src/lib/public-annotations.mjs';
import { atomicJson } from '../content/atomic-json.mjs';
import { ATTACHMENT_EXTENSIONS } from '../content/attachment-types.mjs';
import { writeAttachment } from '../content/attachment-write.mjs';

export { atomicJson } from '../content/atomic-json.mjs';

import { ContentError, createContentStore } from '../content/content-store.mjs';
import { withPublicationLock } from './publication-lock.mjs';

/**
 * @typedef {{ path: string, blob: string, digest: string }} PublishedAsset
 * @typedef {{ pageId: string, sourcePath: string, exportPath: string, snapshot: string, publishedAt: string, url: string }} PublicationEntry
 * @typedef {{ version: number, entries: Record<string, PublicationEntry>, withdrawn?: Record<string, PublicationEntry> }} PublicationManifest
 * @typedef {Record<string, any>} PublicationMetadata Public frontmatter; fields are checked where used.
 * @typedef {{ version: number, pageId: string, noteRevision: string, sourcePath: string, metadata: PublicationMetadata, markdown: string, assets: PublishedAsset[], publishedAt: string }} PublicationSnapshot
 * @typedef {{ markdown: string, path: string, frontmatter: Record<string, any> }} PublishablePage
 */

const parser = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMdx)
  .use(remarkStringify);
const extensions = ATTACHMENT_EXTENSIONS;
const fields = [
  'title',
  'draft',
  'description',
  'date',
  'updatedDate',
  'updated',
  'heroImage',
  'alias',
  'tags',
  'category',
  'series',
  'seriesOrder',
  'seriesLabel',
  'excerpt',
];
const digest = (/** @type {string | Buffer} */ value) =>
  createHash('sha256').update(value).digest('hex');
export const blogSlug = (/** @type {string} */ file) =>
  file
    .replace(/\.mdx?$/, '')
    .split('/')
    .map((part) => githubSlug(part))
    .join('/')
    .replace(/\/index$/, '');

/** @param {{ digest: string, blob: string }} asset */
export function publishedAssetPath(asset) {
  return `_assets/${asset.digest}${path.extname(asset.blob)}`;
}
/**
 * @param {Pick<PublicationSnapshot, 'assets' | 'sourcePath' | 'markdown' | 'metadata'> & { exportPath?: string }} snapshot
 */
export function rewritePublishedAssets(snapshot) {
  const mappings = new Map(
    snapshot.assets.map((asset) => [
      asset.path,
      `/blog/${publishedAssetPath(asset)}`,
    ])
  );
  const resolve = (/** @type {string} */ url) => {
    if (/^(?:[a-z]+:|\/\/|#)/i.test(url)) return url;
    // Both groups accept the empty string and any character, line breaks
    // included (a JSX attribute may span lines), so the pattern always matches.
    const match = /** @type {RegExpExecArray} */ (
      /^([^?#]*)([\s\S]*)$/.exec(url)
    );
    let decoded;
    try {
      decoded = decodeURIComponent(match[1]);
    } catch {
      return url;
    }
    const key = decoded.startsWith('/blog/')
      ? decoded.slice(6)
      : decoded.startsWith('/')
        ? ''
        : path.posix.normalize(
            path.posix.join(path.posix.dirname(snapshot.sourcePath), decoded)
          );
    return mappings.has(key) ? mappings.get(key) + match[2] : url;
  };
  const tree = parser.parse(snapshot.markdown);
  /** @param {any} node an mdast node */
  const walk = (node) => {
    if (['image', 'link', 'definition'].includes(node.type))
      node.url = resolve(node.url);
    for (const attribute of node.attributes || [])
      if (
        [
          'src',
          'href',
          'poster',
          'avatar',
          'video',
          'image',
          'darkImage',
        ].includes(attribute.name) &&
        typeof attribute.value === 'string'
      )
        attribute.value = resolve(attribute.value);
      else if (
        attribute.name === 'photos' &&
        typeof attribute.value === 'string'
      )
        // A space-separated list of copied X photos.
        attribute.value = attribute.value
          .split(/\s+/)
          .filter(Boolean)
          .map(resolve)
          .join(' ');
    for (const child of node.children || []) walk(child);
  };
  walk(tree);
  const metadata = { ...snapshot.metadata };
  if (typeof metadata.heroImage === 'string') {
    const rewritten = resolve(metadata.heroImage);
    if (rewritten.startsWith('/blog/_assets/'))
      metadata.heroImage = path.posix.relative(
        path.posix.dirname(snapshot.exportPath || snapshot.sourcePath),
        rewritten.slice(6)
      );
  }
  return { markdown: parser.stringify(tree), metadata };
}

/**
 * Every Finance* block (view, budget, …) reads the private ledger, so none
 * may be published.
 * @param {string} markdown
 */
export function assertNoFinanceBlocks(markdown) {
  /** @param {any} node an mdast node */
  const visit = (node) => {
    if (typeof node.name === 'string' && /^Finance/.test(node.name))
      throw new ContentError(
        `${node.name} 是私人財務檢視，不會公開，請移除後再發布；要引用股價請用「股價走勢」區塊。`
      );
    for (const child of node.children || []) visit(child);
  };
  visit(parser.parse(markdown));
}

/** @param {string} markdown */
export function pageLinks(markdown) {
  /** @type {string[]} */
  const links = [];
  /** @param {any} node an mdast node */
  const walk = (node) => {
    if (
      (node.type === 'link' || node.type === 'definition') &&
      node.url.startsWith('page:')
    )
      links.push(node.url.slice(5).split('#')[0]);
    for (const child of node.children || []) walk(child);
  };
  walk(parser.parse(markdown));
  return [...new Set(links)];
}
/** Validated workspace files a snapshot of this page would capture. */
/**
 * @param {PublishablePage} page
 * @param {string} notesRoot
 */
export async function assetFiles(page, notesRoot) {
  notesRoot = await realpath(notesRoot);
  /** @type {{ path: string, file: string }[]} */
  const files = [];
  const seen = new Set();
  /** @type {string[]} */
  const references = [];
  /** @param {any} node an mdast node */
  const walk = (node) => {
    if (['image', 'link', 'definition'].includes(node.type))
      references.push(node.url);
    for (const attribute of node.attributes || []) {
      if (
        [
          'src',
          'href',
          'poster',
          'avatar',
          'video',
          'image',
          'darkImage',
        ].includes(attribute.name) &&
        typeof attribute.value === 'string'
      )
        references.push(attribute.value);
      else if (
        attribute.name === 'photos' &&
        typeof attribute.value === 'string'
      )
        references.push(...attribute.value.split(/\s+/).filter(Boolean));
    }
    for (const child of node.children || []) walk(child);
  };
  walk(parser.parse(page.markdown));
  if (typeof page.frontmatter.heroImage === 'string')
    references.push(page.frontmatter.heroImage);
  for (const reference of references) {
    let url;
    try {
      url = decodeURIComponent(reference.split(/[?#]/)[0]);
    } catch {
      continue;
    }
    if (/^(?:[a-z]+:|\/\/)/i.test(url)) continue;
    if (!extensions.has(path.extname(url).toLowerCase())) continue;
    const file = url.startsWith('/blog/')
      ? path.resolve(notesRoot, url.slice(6))
      : url.startsWith('/')
        ? null
        : path.resolve(path.dirname(path.join(notesRoot, page.path)), url);
    if (!file?.startsWith(`${path.resolve(notesRoot)}${path.sep}`))
      throw new ContentError(`Attachment escapes workspace: ${url}`);
    // Hidden folders hold private data such as the ledger and its receipts (.finance).
    if (
      path
        .relative(notesRoot, file)
        .split(path.sep)
        .some((part) => part.startsWith('.'))
    )
      throw new ContentError(`Hidden files are not publishable: ${url}`);
    let actual;
    try {
      actual = await realpath(file);
    } catch {
      throw new ContentError(`Missing attachment: ${url}`);
    }
    if (actual !== file)
      throw new ContentError(`Symlink attachment is not exportable: ${url}`);
    const relative = path.relative(notesRoot, file).split(path.sep).join('/');
    if (seen.has(relative)) continue;
    seen.add(relative);
    files.push({ path: relative, file });
  }
  return files;
}
/**
 * @param {PublishablePage} page
 * @param {string} notesRoot
 * @param {string} root
 */
export async function captureAssets(page, notesRoot, root) {
  /** @type {PublishedAsset[]} */
  const assets = [];
  for (const { path: relative, file } of await assetFiles(page, notesRoot)) {
    const bytes = await readFile(file);
    const hash = digest(bytes);
    const blob = `assets/${hash}${path.extname(file).toLowerCase()}`;
    await mkdir(root, { recursive: true });
    await writeAttachment(
      root,
      path.join(root, 'assets'),
      path.basename(blob),
      bytes,
      { deduplicate: true }
    );
    assets.push({ path: relative, blob, digest: hash });
  }
  return assets;
}
/** Not By AI is the default: only a missing/null value or `true` declares it. */
export const declaresNotByAi = (/** @type {unknown} */ value) =>
  value == null || value === true;
/**
 * The 「最後更新」 day a republish shows. A first publish has none. When the
 * article text changed since the last publish and nobody set a new date by
 * hand, it becomes today (local time); otherwise the date stays as it was.
 *
 * @param {PublicationMetadata} metadata
 * @param {PublicationMetadata} previousMetadata
 * @param {string | undefined} previousMarkdown
 * @param {string} markdown
 * @param {string} [today]
 */
export function updatedDateFor(
  metadata,
  previousMetadata,
  previousMarkdown,
  markdown,
  today = localDay()
) {
  const current = metadata.updatedDate ?? metadata.updated;
  if (previousMarkdown === undefined || previousMarkdown === markdown)
    return current;
  const before = previousMetadata.updatedDate ?? previousMetadata.updated;
  if (current != null && String(current) !== String(before ?? ''))
    return current;
  return today;
}
/**
 * Public metadata a publish with these settings would store; mirrors the panel defaults.
 *
 * @param {PublishablePage & { id: string }} page
 * @param {Record<string, any>} [settings]
 * @param {PublicationMetadata} [previousMetadata]
 */
export function projectMetadata(page, settings = {}, previousMetadata = {}) {
  /** @type {PublicationMetadata} */
  const metadata = {};
  for (const field of fields) {
    const value = Object.hasOwn(settings, field)
      ? settings[field]
      : Object.hasOwn(previousMetadata, field)
        ? previousMetadata[field]
        : page.frontmatter[field];
    if (value != null && value !== '') metadata[field] = value;
  }
  metadata.title = String(
    metadata.title || page.frontmatter.title || ''
  ).trim();
  const annotations = projectPublicAnnotations(
    page.frontmatter.annotations,
    page.markdown,
    page.path?.endsWith('.md') ? 'md' : 'mdx'
  );
  if (annotations.length) metadata.publicAnnotations = annotations;
  const summary = page.frontmatter.aiSummary;
  if (typeof summary === 'string' && summary.trim())
    metadata.aiSummary = summary.trim();
  // Every post is the author's own writing by default; a page opts out with
  // `notByAi: false`. Unknown formats are not read as a declaration. A missing
  // field stays missing so older snapshots keep the default; the setting is
  // never inherited from an old snapshot or a publish override.
  if (!declaresNotByAi(page.frontmatter.notByAi)) metadata.notByAi = false;
  else if (page.frontmatter.notByAi === true) metadata.notByAi = true;
  metadata.id = page.id;
  metadata.published = true;
  return metadata;
}
const canonical = (/** @type {unknown} */ value) =>
  JSON.stringify(value, (_, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((key) => [key, item[key]])
        )
      : item
  );
// Multiple store instances in this process must not overwrite one another's
// manifest. SQLite coordinates other processes; raw bytes also detect external
// edits made outside the publication service immediately before rename.
/** @type {Map<string, Promise<unknown>>} */
const publicationQueues = new Map();
/**
 * @param {string} root
 * @param {{ notesRoot: string, writeManifest?: typeof atomicJson }} options
 */
export function createPublicationStore(
  root,
  { notesRoot, writeManifest = atomicJson }
) {
  root = path.resolve(root);
  const notes = createContentStore(notesRoot);
  /**
   * @template T
   * @param {() => Promise<T>} fn
   */
  const serial = (fn) => {
    const result = (publicationQueues.get(root) ?? Promise.resolve()).then(() =>
      withPublicationLock(root, fn)
    );
    const settled = result.catch(() => {});
    publicationQueues.set(root, settled);
    settled.then(() => {
      if (publicationQueues.get(root) === settled)
        publicationQueues.delete(root);
    });
    return result;
  };
  const manifestFile = path.join(root, 'manifest.json');
  // Reuse attachment digests until the file's size, times or inode change.
  /** @type {Map<string, { key: string, hash: string }>} */
  const digests = new Map();
  /** @param {string} file */
  async function fileDigest(file) {
    const info = await stat(file);
    const key = `${info.size}:${info.mtimeMs}:${info.ctimeMs}:${info.ino}`;
    const cached = digests.get(file);
    if (cached?.key === key) return cached.hash;
    const hash = digest(await readFile(file));
    digests.set(file, { key, hash });
    return hash;
  }
  /** Which public parts differ between the saved snapshot and a publish of `page` now. */
  /**
   * @param {StoredPage} page
   * @param {PublicationSnapshot} saved
   */
  async function differences(page, saved) {
    /** @type {string[]} */
    const changes = [];
    /** What a reviewer needs to see each change: texts, changed public fields, attachment paths. */
    /** @type {{ markdown?: { before: string, after: string }, metadata?: { key: string, before: unknown, after: unknown }[], assets?: { added: string[], removed: string[], changed: string[] } }} */
    const review = {};
    if (page.markdown !== saved.markdown) {
      changes.push('markdown');
      review.markdown = { before: saved.markdown, after: page.markdown };
    }
    const metadata = projectMetadata(page, {}, saved.metadata);
    metadata.date ??= saved.metadata.date;
    if (canonical(metadata) !== canonical(saved.metadata)) {
      changes.push('metadata');
      review.metadata = [
        ...new Set([...Object.keys(saved.metadata), ...Object.keys(metadata)]),
      ]
        .filter(
          (key) =>
            canonical(saved.metadata[key] ?? null) !==
            canonical(metadata[key] ?? null)
        )
        .map((key) => ({
          key,
          before: saved.metadata[key] ?? null,
          after: metadata[key] ?? null,
        }));
    }
    try {
      const current = await Promise.all(
        (await assetFiles(page, notesRoot)).map(async (asset) => ({
          path: asset.path,
          digest: await fileDigest(asset.file),
        }))
      );
      const before = saved.assets.map((asset) => ({
        path: asset.path,
        digest: asset.digest,
      }));
      if (canonical(current) !== canonical(before)) {
        changes.push('assets');
        const was = new Map(before.map((asset) => [asset.path, asset.digest]));
        const now = new Map(current.map((asset) => [asset.path, asset.digest]));
        review.assets = {
          added: [...now.keys()].filter((key) => !was.has(key)),
          removed: [...was.keys()].filter((key) => !now.has(key)),
          changed: [...now.keys()].filter(
            (key) => was.has(key) && was.get(key) !== now.get(key)
          ),
        };
      }
    } catch (error) {
      if (
        !(error instanceof ContentError) &&
        /** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT'
      )
        throw error;
      changes.push('assets');
    }
    return { changes, review };
  }
  /** @returns {Promise<{ state: PublicationManifest, raw: string | null }>} */
  async function readManifest() {
    let raw;
    try {
      raw = await readFile(manifestFile, 'utf8');
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
        return { state: { version: 1, entries: {} }, raw: null };
      throw error;
    }
    try {
      /** @type {PublicationManifest} */
      const state = JSON.parse(raw);
      const object = (/** @type {any} */ value) =>
        value && typeof value === 'object' && !Array.isArray(value);
      const entries = (/** @type {any} */ value) =>
        object(value) &&
        Object.entries(value).every(
          ([id, entry]) =>
            object(entry) &&
            entry.pageId === id &&
            typeof entry.sourcePath === 'string' &&
            typeof entry.exportPath === 'string' &&
            typeof entry.url === 'string' &&
            typeof entry.publishedAt === 'string' &&
            /^[a-f0-9]{64}$/.test(entry.snapshot)
        );
      if (
        !object(state) ||
        state.version !== 1 ||
        !entries(state.entries) ||
        (state.withdrawn != null && !entries(state.withdrawn))
      )
        throw new Error('Unsupported publication manifest');
      return { state, raw };
    } catch {
      const error = new ContentError(
        '公開快照清單損毀或版本不支援，未寫入；請先備份 manifest.json 與快照／附件，再核對或還原。',
        409
      );
      error.code = 'PUBLICATION_MANIFEST_INVALID';
      throw error;
    }
  }
  async function manifest() {
    return (await readManifest()).state;
  }
  /**
   * @param {PublicationManifest} state
   * @param {string | null} original the raw manifest the change was based on
   */
  async function commitManifest(state, original) {
    await writeManifest(manifestFile, state, {
      beforeCommit: async () => {
        if ((await readManifest()).raw !== original) {
          const error = new ContentError(
            '公開快照清單已變更，本次未切換；請重新讀取目前狀態再操作。',
            409
          );
          error.code = 'PUBLICATION_MANIFEST_CHANGED';
          throw error;
        }
      },
    });
  }
  /**
   * @param {unknown} cause
   * @param {string} stage
   * @param {boolean} attempted
   */
  function writeError(cause, stage, attempted) {
    if (
      /** @type {{ code?: string } | undefined} */ (cause)?.code ===
      'PUBLICATION_MANIFEST_CHANGED'
    )
      return cause;
    const error = new ContentError(
      attempted
        ? `公開快照清單的切換結果尚未全部確認（${stage}）；可能已切換為完整新版本，已寫入的快照與附件會保留。請重新讀取發布狀態後核對，不要盲目重送；本機快照不代表已部署上線。${cause instanceof Error ? cause.message : String(cause)}`
        : `公開快照準備失敗（${stage}），本次尚未切換公開清單；已完成的完整檔案會保留。請先檢查原因與目前發布狀態，再決定是否重試。${cause instanceof Error ? cause.message : String(cause)}`,
      /** @type {{ status?: number } | undefined} */ (cause)?.status ?? 503
    );
    error.code = attempted
      ? 'PUBLICATION_WRITE_UNCONFIRMED'
      : 'PUBLICATION_PREPARATION_FAILED';
    error.cause = cause;
    return error;
  }
  /**
   * @param {{ snapshot: string | null }} entry a manifest entry, or a digest from a query string
   * @returns {Promise<PublicationSnapshot>}
   */
  async function snapshot(entry) {
    // `test` reads a missing digest (null) as "null", which the pattern refuses.
    if (!/^[a-f0-9]{64}$/.test(/** @type {string} */ (entry.snapshot)))
      throw new ContentError('Invalid snapshot reference');
    const raw = await readFile(
      path.join(root, 'snapshots', `${entry.snapshot}.json`),
      'utf8'
    ).catch((error) => {
      if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
        throw new ContentError('找不到發布快照。', 404);
      throw error;
    });
    if (digest(raw) !== entry.snapshot)
      throw new ContentError('Snapshot content does not match its digest');
    return JSON.parse(raw);
  }
  /** @param {StoredPage} page */
  async function status(page) {
    const state = await manifest();
    const entry = state.entries[page.id];
    if (!entry) {
      const previous = state.withdrawn?.[page.id];
      return {
        publication: null,
        changed: false,
        previousPublication: previous
          ? { ...previous, metadata: (await snapshot(previous)).metadata }
          : null,
      };
    }
    const saved = await snapshot(entry);
    const { changes, review } = await differences(page, saved);
    return {
      publication: { ...entry, metadata: saved.metadata },
      changed: changes.length > 0,
      changes,
      ...(changes.length ? { review } : {}),
    };
  }
  /**
   * @param {PublicationEntry | undefined} current
   * @param {unknown} expected the snapshot digest the caller last saw
   */
  function checkExpected(current, expected) {
    if ((current?.snapshot ?? null) !== (expected ?? null))
      throw new ContentError(
        'Publication changed. Reload its status before updating.',
        409
      );
  }
  /**
   * @param {StoredPage} page
   * @param {Record<string, any>} [settings]
   * @param {unknown} [expected] the snapshot digest the caller last saw
   * @param {string[]} [migrationIds] pages published in the same migration
   */
  async function publish(
    page,
    settings = {},
    expected = null,
    migrationIds = []
  ) {
    return serial(async () => {
      const latest = await notes.read(page.path);
      if (hasUnresolvedOfflineReferences(latest.markdown))
        throw new ContentError('離線附件尚未完成，不能發布。', 409);
      if (latest.revision !== page.revision)
        throw new ContentError('Note changed before publication.', 409);
      if (
        latest.frontmatter.draft === true ||
        latest.frontmatter.draft === 'true' ||
        settings.draft === true ||
        settings.draft === 'true'
      )
        throw new ContentError(
          'Drafts cannot be published. Clear draft status first.'
        );
      if (latest.frontmatter.deletedAt)
        throw new ContentError('Restore the note before publishing.');
      const { state: current, raw: originalManifest } = await readManifest();
      const previous = current.entries[page.id] ?? current.withdrawn?.[page.id];
      checkExpected(current.entries[page.id], expected);
      const exportPath =
        previous?.exportPath ??
        settings.exportPath ??
        `${githubSlug(settings.slug || page.frontmatter.title || page.routeId)}.mdx`;
      if (
        !/\.mdx?$/.test(exportPath) ||
        path.isAbsolute(exportPath) ||
        exportPath.split('/').some((part) => part.startsWith('.')) ||
        exportPath.includes('\\')
      )
        throw new ContentError('Invalid Blog export path');
      const slug = blogSlug(exportPath);
      if (
        !slug ||
        Object.values(current.entries).some(
          (entry) =>
            entry.pageId !== page.id && blogSlug(entry.exportPath) === slug
        )
      )
        throw new ContentError('Blog URL is already in use');
      const allowed = new Set([
        ...Object.keys(current.entries),
        ...migrationIds,
        page.id,
      ]);
      for (const linked of pageLinks(page.markdown))
        if (!allowed.has(linked))
          throw new ContentError(
            `Blog links to a note without a published version: ${linked}`
          );
      const previousMetadata = previous
        ? (await snapshot(previous)).metadata
        : {};
      const metadata = projectMetadata(page, settings, previousMetadata);
      // A first publish is dated when it goes public, not when the note was
      // created: the note's own `date` is ignored unless a date was given.
      // Later publishes keep the first date unless a new one is given.
      if (!settings.date) {
        if (previousMetadata.date) metadata.date = previousMetadata.date;
        else delete metadata.date;
      }
      if (!metadata.title) throw new ContentError('Blog title is required');
      assertNoFinanceBlocks(page.markdown);
      let stage = '附件準備';
      let attempted = false;
      try {
        const assets = await captureAssets(page, notesRoot, root);
        const publishedAt = new Date().toISOString();
        metadata.date ??= publishedAt;
        // Linked database views become static tables of published rows only.
        // Loaded lazily: it needs TypeScript sources, and export-blog runs this
        // module under plain node.
        const { snapshotDatabaseViews } = await import(
          '../content/database-snapshot.mjs'
        );
        const markdown = await snapshotDatabaseViews(page.markdown, {
          store: notes,
          include: (id) => Boolean(current.entries[id]),
          rowUrl: (id) => current.entries[id]?.url ?? '',
        });
        const updatedDate = updatedDateFor(
          metadata,
          previousMetadata,
          previous ? (await snapshot(previous)).markdown : undefined,
          markdown
        );
        if (updatedDate) metadata.updatedDate = updatedDate;
        const saved = {
          version: 1,
          pageId: page.id,
          noteRevision: page.revision,
          sourcePath: page.path,
          metadata,
          markdown,
          assets,
          publishedAt,
        };
        const raw = `${JSON.stringify(saved, null, 2)}\n`;
        const hash = digest(raw);
        stage = '快照準備';
        await mkdir(root, { recursive: true });
        await writeAttachment(
          root,
          path.join(root, 'snapshots'),
          `${hash}.json`,
          Buffer.from(raw),
          { deduplicate: true }
        );
        if ((await notes.read(page.path)).revision !== page.revision)
          throw new ContentError(
            'Note changed while preparing publication.',
            409
          );
        const entry = {
          pageId: page.id,
          sourcePath: page.path,
          exportPath,
          snapshot: hash,
          publishedAt,
          url: `/blog/${slug}/`,
        };
        current.entries[page.id] = entry;
        if (current.withdrawn) delete current.withdrawn[page.id];
        stage = '清單切換';
        attempted = true;
        await commitManifest(current, originalManifest);
        stage = '狀態確認';
        return await status(page);
      } catch (cause) {
        throw writeError(cause, stage, attempted);
      }
    });
  }
  /**
   * @param {string} pageId
   * @param {unknown} expected the snapshot digest the caller last saw
   */
  async function withdraw(pageId, expected) {
    return serial(async () => {
      const { state: current, raw: originalManifest } = await readManifest();
      checkExpected(current.entries[pageId], expected);
      if (current.entries[pageId]) {
        current.withdrawn ??= {};
        current.withdrawn[pageId] = current.entries[pageId];
      }
      delete current.entries[pageId];
      try {
        await commitManifest(current, originalManifest);
      } catch (cause) {
        throw writeError(cause, '撤下本機公開快照', true);
      }
      return { publication: null, changed: false };
    });
  }
  /**
   * Puts a withdrawn page's last public snapshot back, unchanged.
   * @param {string} pageId
   * @param {unknown} expected the withdrawn snapshot digest the caller previewed
   */
  async function reinstate(pageId, expected) {
    return serial(async () => {
      const { state: current, raw: originalManifest } = await readManifest();
      const previous = current.withdrawn?.[pageId];
      if (
        current.entries[pageId] ||
        !previous ||
        previous.snapshot !== expected
      )
        throw new ContentError(
          'Publication changed. Reload its status before updating.',
          409
        );
      const saved = await snapshot(previous);
      current.entries[pageId] = previous;
      delete current.withdrawn?.[pageId];
      try {
        await commitManifest(current, originalManifest);
      } catch (cause) {
        throw writeError(cause, '恢復本機公開快照', true);
      }
      return {
        publication: { ...previous, metadata: saved.metadata },
        changed: false,
      };
    });
  }
  async function active() {
    const current = await manifest();
    return Promise.all(
      Object.values(current.entries).map(async (entry) => ({
        ...entry,
        data: await snapshot(entry),
      }))
    );
  }
  return { manifest, status, publish, withdraw, reinstate, active, snapshot };
}
