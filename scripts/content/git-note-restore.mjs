// @ts-check
/** @import { ContentStore, NotePayload, StoredPage } from './note-types' */
/** @import { createWorkspaceGit } from '../workspace/workspace-git.mjs' */
import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { open, realpath } from 'node:fs/promises';
import path from 'node:path';
import { ATTACHMENT_EXTENSIONS } from './attachment-types.mjs';
import { ContentError } from './content-errors.mjs';
import { pathRedirects } from './note-paths.mjs';
import { localReference, noteReferences } from './note-references.mjs';

const digest = (/** @type {string | Buffer} */ value) =>
  createHash('sha256').update(value).digest('hex');
const unavailable = (/** @type {string} */ message) =>
  new ContentError(message, 409);
const TTL = 10 * 60 * 1000;

/**
 * Short-lived review plans; durable write acknowledgements use the existing save service.
 *
 * @param {{
 *   git: Pick<ReturnType<typeof createWorkspaceGit>, 'noteVersion'>,
 *   store: ContentStore,
 *   notesRoot: string,
 *   checkpoint: (page: StoredPage, options?: { force?: boolean }) => Promise<unknown>,
 *   save: (payload: NotePayload) => Promise<{ post: StoredPage }>,
 * }} services
 */
export function createGitNoteRestore({
  git,
  store,
  notesRoot,
  checkpoint,
  save,
}) {
  /**
   * @type {Map<string, {
   *   input: Record<string, unknown>,
   *   preview: Awaited<ReturnType<typeof candidate>>,
   *   token: string,
   *   created: number,
   *   state: string,
   * }>}
   */
  const plans = new Map();
  /** @param {any} input a request body, checked here */
  async function page(input) {
    if (
      !input ||
      typeof input.path !== 'string' ||
      typeof input.pageId !== 'string'
    )
      throw unavailable('請指定目前筆記的路徑與穩定 ID。');
    const current = await store.read(input.path);
    if (current.id !== input.pageId || current.revision !== input.revision)
      throw unavailable('筆記已變更，請重新讀取並檢視還原內容。');
    if (current.frontmatter.locked || current.frontmatter.deletedAt)
      throw unavailable('鎖定或垃圾桶中的筆記不能還原 Git 內容。');
    return current;
  }
  /**
   * @param {string} markdown
   * @param {string} historicalPath
   */
  async function assets(markdown, historicalPath) {
    if (
      !historicalPath ||
      historicalPath.startsWith('../') ||
      path.posix.isAbsolute(historicalPath)
    )
      throw unavailable('歷史來源不在可對應的筆記目錄，請先人工整理附件。');
    const root = await realpath(notesRoot);
    const targets = new Set();
    const pages = await store.list();
    const ids = new Map(pages.map((item) => [item.path, item.id]));
    const pageIds = new Set(pages.map((item) => item.id));
    for (const [old, item] of Object.entries(
      (await pathRedirects(root)).redirects
    ))
      if (pageIds.has(item.id)) ids.set(old, item.id);
    let rewritten;
    try {
      rewritten = noteReferences(
        markdown,
        historicalPath.endsWith('.md') ? 'md' : 'mdx',
        (url) => {
          const reference = localReference(url, historicalPath);
          if (!reference) return url;
          if (ids.has(reference.target))
            return `page:${ids.get(reference.target)}${reference.suffix}`;
          if (
            ATTACHMENT_EXTENSIONS.has(
              path.posix.extname(reference.target).toLowerCase()
            )
          )
            targets.add(reference.target);
          // Root-based workspace URLs keep their meaning after a title/path change.
          return `/blog/${reference.target.split('/').map(encodeURIComponent).join('/')}${reference.suffix}`;
        }
      ).markdown;
    } catch (cause) {
      throw unavailable(
        `歷史正文無法安全核對連結，未重新序列化或執行 MDX。${/** @type {Error} */ (cause).message}`
      );
    }
    if (targets.size > 200) throw unavailable('附件數量超過本次還原上限。');
    const verified = [];
    let total = 0;
    for (const target of [...targets].sort()) {
      const file = path.resolve(root, target);
      if (!file.startsWith(`${root}${path.sep}`))
        throw unavailable('歷史附件超出筆記目錄。');
      let handle;
      try {
        if ((await realpath(file)) !== file)
          throw unavailable('歷史附件含有 symlink，未還原。');
        handle = await open(
          file,
          constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
        );
        const before = await handle.stat();
        total += before.size;
        if (
          !before.isFile() ||
          before.nlink !== 1 ||
          before.size > 50 * 1024 * 1024 ||
          total > 100 * 1024 * 1024
        )
          throw unavailable('歷史附件不是獨立的一般檔案，或超過本次大小上限。');
        const bytes = Buffer.alloc(before.size + 1);
        let length = 0;
        while (length < bytes.length) {
          const result = await handle.read(
            bytes,
            length,
            bytes.length - length,
            length
          );
          if (!result.bytesRead) break;
          length += result.bytesRead;
        }
        const after = await handle.stat();
        if (
          length !== before.size ||
          before.mtimeMs !== after.mtimeMs ||
          before.ctimeMs !== after.ctimeMs
        )
          throw unavailable('附件在核對期間變更，請重新檢視。');
        verified.push({
          path: target,
          size: length,
          digest: digest(bytes.subarray(0, length)),
        });
      } catch (cause) {
        if (/** @type {NodeJS.ErrnoException} */ (cause).code === 'ENOENT')
          throw unavailable(
            `歷史附件已遺失：${target}。本次只還原筆記，請先恢復附件。`
          );
        throw cause;
      } finally {
        await handle?.close();
      }
    }
    return { markdown: rewritten, assets: verified };
  }
  /** @param {any} input */
  async function candidate(input) {
    const current = await page(input);
    const source = await git.noteVersion(
      current.path,
      current.id,
      input.commitId
    );
    const mapped = await assets(source.markdown, source.notePath);
    const title = source.title?.trim()
      ? source.title
      : current.frontmatter.title;
    return {
      pageId: current.id,
      path: current.path,
      revision: current.revision,
      commitId: source.id,
      historicalPath: source.path,
      sourceHash: source.sourceHash,
      legacyIdentity: source.legacyIdentity,
      title,
      previousTitle: current.frontmatter.title,
      currentMarkdown: current.markdown,
      ...mapped,
    };
  }
  /** @param {any} input a request body */
  async function prepare(input) {
    for (const [id, item] of plans)
      if (Date.now() - item.created > TTL) plans.delete(id);
    if (plans.size >= 32)
      throw unavailable('還原預覽數量已達上限，請稍後重新檢視。');
    const preview = await candidate(input);
    // Check again after Git and asset I/O, before offering the review.
    await page(input);
    const id = randomUUID(),
      token = digest(JSON.stringify(preview));
    plans.set(id, {
      input: {
        path: input.path,
        pageId: input.pageId,
        revision: input.revision,
        commitId: input.commitId,
      },
      preview,
      token,
      created: Date.now(),
      state: 'prepared',
    });
    return { id, token, ...preview };
  }
  /** @param {any} input a request body */
  async function apply(input) {
    const plan = plans.get(input?.id);
    if (!plan || plan.token !== input.token || Date.now() - plan.created > TTL)
      throw unavailable('還原預覽已過期或伺服器已重啟，請重新檢視。');
    if (plan.state !== 'prepared')
      throw unavailable(
        '這次還原已送出，請重新讀取目前筆記核對，不要重送舊要求。'
      );
    // Mark synchronously before any await so duplicate clicks cannot start another writer.
    plan.state = 'applying';
    try {
      const fresh = await candidate(plan.input);
      if (digest(JSON.stringify(fresh)) !== plan.token)
        throw unavailable('歷史、附件或筆記已變更，未套用舊還原預覽。');
      const current = await page(plan.input);
      await checkpoint(current, { force: true });
      const result = await save({
        requestId: input.id,
        path: current.path,
        revision: current.revision,
        frontmatter: { title: fresh.title },
        markdown: fresh.markdown,
      });
      if (result.post.id !== current.id)
        throw unavailable('還原結果身分未確認，請重新讀取筆記。');
      plan.state = 'completed';
      return { ...result, restoredFrom: fresh.commitId };
    } catch (cause) {
      plan.state = 'unconfirmed';
      throw cause;
    }
  }
  return { prepare, apply };
}
