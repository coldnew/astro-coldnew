import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  componentByName,
  writeComponent,
} from '../src/components/cms/component-registry.ts';
import { THEME_BOOT_SCRIPT } from '../src/components/cms/theme.ts';
import { articleSummaryDetails } from '../src/lib/article-content.ts';
import { imageFileMime, isHeifImage } from '../src/lib/image-files.ts';
import { localDay } from '../src/lib/local-day.mjs';
import { hasUnresolvedOfflineReferences } from '../src/lib/offline-attachment-refs.ts';
import { summaryFreshness } from '../src/lib/page-notes.mjs';
import { workspaceFeatures } from '../src/lib/workspace-features.ts';
import { resolveAiContext } from './ai-context.mjs';
import { createAiService } from './ai-service.mjs';
import { generatePageSummary } from './ai-summary.mjs';
import { suggestPageTags } from './ai-tags.mjs';
import {
  ATTACHMENT_EXTENSIONS,
  attachmentKind,
  HTML_SANDBOX_CSP,
  INLINE,
  MIME_TYPES,
  sandboxed,
} from './attachment-types.mjs';
import { writeAttachment } from './attachment-write.mjs';
import { createBlogDeployer } from './blog-deploy.mjs';
import { createBookmarkService } from './bookmark-service.mjs';
import { createCardCache } from './card-cache.mjs';
import { createChatAgent, safeMdx } from './chat-agent.mjs';
import {
  checkAiMdx,
  createNoteTools,
  resolveInside,
} from './chat-note-tools.mjs';
import { createChatStore } from './chat-store.mjs';
import { ContentError, createContentStore } from './content-store.mjs';
import { createDailyNotes } from './daily-notes.mjs';
import { snapshotDatabaseViews } from './database-snapshot.mjs';
import { createDatabases } from './databases.mjs';
import { createDiagramStore } from './diagram-store.mjs';
import { createDiagramTools } from './diagram-tools.mjs';
import { createFinanceApi } from './finance-api.mjs';
import { createGitNoteRestore } from './git-note-restore.mjs';
import { createGitHubService } from './github-service.mjs';
import { heifToJpeg } from './heif-image.mjs';
import { createInbox } from './inbox.mjs';
import { createLeetCodeImporter } from './leetcode-importer.mjs';
import { runCodeAgainstCases } from './leetcode-runner.mjs';
import { createLeetCodeService } from './leetcode-service.mjs';
import {
  noteTimingHeader,
  timeNotePhase,
  timeNoteSave,
} from './lib/note-timing.mjs';
import { createLinkRenameOperations } from './link-rename-operations.mjs';
import { createNoteDeltas } from './note-deltas.mjs';
import { createNoteHistory } from './note-history.mjs';
import {
  stringifyNote,
  titleFileName,
  validWorkspaceId,
} from './note-paths.mjs';
import { applyNotionImport, planNotionImport } from './notion-importer.mjs';
import { backlinks, excerpt } from './page-backlinks.mjs';
import { createPageIndex } from './page-index.mjs';
import {
  createPublicationStore,
  pageLinks,
  projectMetadata,
  publishedAssetPath,
  rewritePublishedAssets,
} from './publication-store.mjs';
import { createReliableNoteSave } from './reliable-note-save.mjs';
import { createRepoCache, createRepoTools } from './repo-access.mjs';
import { toggleTaskLine } from './task-toggle.mjs';
import { createTrashOperations } from './trash-operations.mjs';
import { createTrashRecovery } from './trash-recovery.mjs';
import { createTrashReview } from './trash-review.mjs';
import { createTwitterService } from './twitter-service.mjs';
import { findTitleMentions, linkMention } from './unlinked-mentions.mjs';
import { createBlueprintService } from './workspace-blueprints.mjs';
import { createWorkspaceGit } from './workspace-git.mjs';
import { pagesDir, publicationDir } from './workspace-paths.mjs';
import { createWorkspacePresence } from './workspace-presence.mjs';
import { createWorkspaceRegistry } from './workspace-registry.mjs';
import { withWorkspaceSource } from './workspace-transition.mjs';
import { createWorkspaceWatcher } from './workspace-watcher.mjs';

/**
 * @param {{ root?: string, publicationsRoot?: string, htmlProvider?: () => Promise<string>, serveRoot?: boolean, renderPreview?: (...args: any[]) => Promise<string>, deploy?: boolean, commitOnPublish?: boolean }} options
 */
export function createWorkspaceApi({
  root = pagesDir(),
  publicationsRoot = publicationDir(),
  htmlProvider,
  serveRoot = false,
  renderPreview,
  // Servers pass true so publishing deploys the site; tests never deploy.
  deploy = false,
  // Commit each publish to the workspace repository. Defaults to on only for
  // the real workspace (same gate as deploying); tests opt in explicitly.
  commitOnPublish,
} = {}) {
  const BLOG_DIR = path.resolve(root);
  const withSource = (operation) => withWorkspaceSource(BLOG_DIR, operation);
  const git = createWorkspaceGit({
    workspace: path.dirname(BLOG_DIR),
    publications: publicationsRoot,
  });
  // Private checkpoints next to pages/, ignored by Git and the public build.
  const history = createNoteHistory(
    path.join(path.dirname(BLOG_DIR), 'history'),
    process.env.NOTES_HISTORY_WINDOW_MS
      ? { windowMs: Number(process.env.NOTES_HISTORY_WINDOW_MS) }
      : {}
  );
  const checkpoint = (page, options) =>
    timeNotePhase('checkpoint', () =>
      history.checkpoint(
        page.id,
        stringifyNote(page.markdown, page.frontmatter),
        options
      )
    );
  const SUPPORTED_EXTENSIONS = new Set(['.md', '.mdx']);
  const SUPPORTED_IMAGE_TYPES = new Map([
    ['image/png', '.png'],
    ['image/jpeg', '.jpg'],
    ['image/gif', '.gif'],
    ['image/webp', '.webp'],
    ['image/avif', '.avif'],
    ['image/svg+xml', '.svg'],
  ]);
  const SUPPORTED_IMAGE_EXTENSIONS = new Set([
    ...SUPPORTED_IMAGE_TYPES.values(),
    '.jpeg',
  ]);
  const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
  // Attachments are versioned with the notes; keep the repository small.
  const MAX_FILE_BYTES = 50 * 1024 * 1024;

  function sendJson(res, status, payload) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(payload));
  }

  function sendHtml(res, status, html) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(html);
  }

  function sendNotFound(res) {
    sendJson(res, 404, { error: 'Not found' });
  }

  function getCmsHtml() {
    return `<!doctype html>
<html lang="zh-TW">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>筆記工作區</title>
    <meta name="color-scheme" content="light dark">
    <script>${THEME_BOOT_SCRIPT}</script>
    <script type="module">
      import RefreshRuntime from '/@react-refresh';
      RefreshRuntime.injectIntoGlobalHook(window);
      window.$RefreshReg$ = () => {};
      window.$RefreshSig$ = () => (type) => type;
      window.__vite_plugin_react_preamble_installed__ = true;
    </script>
  </head>
  <body class="cms-page">
    <div id="cms-root">
      <div class="cms-loading">
        <strong>載入筆記工作區…</strong>
      </div>
    </div>
    <script type="module" src="/src/components/cms/client.tsx"></script>
  </body>
</html>`;
  }

  function getRequestBody(req) {
    return new Promise((resolve, reject) => {
      let body = '';
      req.setEncoding('utf8');
      req.on('data', (chunk) => {
        body += chunk;
        if (body.length > 18 * 1024 * 1024) {
          reject(new Error('Request too large'));
          req.destroy();
        }
      });
      req.on('end', () => resolve(body));
      req.on('error', reject);
    });
  }

  async function parseZipUpload(req) {
    const contentType = req.headers['content-type'] || '';
    if (contentType.includes('application/json')) {
      const payload = JSON.parse(await getRequestBody(req));
      if (!payload.zipBase64) {
        throw new ContentError('缺少 zipBase64 欄位', 400);
      }
      return {
        zipBuffer: Buffer.from(payload.zipBase64, 'base64'),
        options: payload.options || {},
      };
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 100 * 1024 * 1024) {
        req.destroy();
        throw new ContentError('ZIP 檔案超過 100 MB 上限', 413);
      }
      chunks.push(chunk);
    }
    if (size === 0) {
      throw new ContentError('檔案是空的', 400);
    }
    return {
      zipBuffer: Buffer.concat(chunks),
      options: {},
    };
  }

  function normalizePostPath(value) {
    if (typeof value !== 'string' || value.length === 0) {
      throw new Error('Missing post path');
    }

    const decoded = decodeURIComponent(value);
    if (path.isAbsolute(decoded) || decoded.includes('\0')) {
      throw new Error('Invalid post path');
    }

    const normalized = path.normalize(decoded);
    if (
      normalized.startsWith('..') ||
      normalized.includes(`${path.sep}..${path.sep}`)
    ) {
      throw new Error('Invalid post path');
    }

    const ext = path.extname(normalized);
    if (!SUPPORTED_EXTENSIONS.has(ext)) {
      throw new Error('Post path must end with .md or .mdx');
    }

    return normalized;
  }

  function resolvePostPath(value) {
    const relativePath = normalizePostPath(value);
    const fullPath = path.resolve(BLOG_DIR, relativePath);

    if (!fullPath.startsWith(`${BLOG_DIR}${path.sep}`)) {
      throw new Error('Post path escapes blog content directory');
    }

    return { relativePath, fullPath };
  }

  function slugifyFileName(value) {
    return value
      .trim()
      .toLowerCase()
      .replace(/[\\/:*?"<>|]+/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
  }

  function sanitizeAssetFileName(value, fallbackExt, fallbackName = 'image') {
    const parsed = path.parse(value || '');
    const base =
      slugifyFileName(parsed.name || fallbackName)
        .replace(/\.+/g, '-')
        .slice(0, 80) || fallbackName;
    const ext = parsed.ext.toLowerCase() || fallbackExt;
    return `${base}${ext}`;
  }

  function normalizeAssetUrlPart(value) {
    return value.split(path.sep).join('/');
  }

  const store = createContentStore(BLOG_DIR);
  const ai = createAiService(path.dirname(BLOG_DIR));
  /** Content-addressed attachments: X media and bookmark images. */
  const saveHashedFile = async (folder, bytes, extension) => {
    const directory = path.join(BLOG_DIR, folder);
    const name = `${createHash('sha256').update(bytes).digest('hex')}.${extension}`;
    await withSource(() =>
      writeAttachment(BLOG_DIR, directory, name, bytes, { deduplicate: true })
    );
    return `/blog/${folder}/${name}`;
  };
  const saveTwitterFile = async (bytes, extension = 'webp') => {
    if (!['webp', 'mp4'].includes(extension))
      throw new ContentError('Invalid X attachment type');
    return saveHashedFile('_twitter', bytes, extension);
  };
  const bookmarks = createBookmarkService({
    saveImage: (bytes) => saveHashedFile('_bookmarks', bytes, 'webp'),
  });
  // Card files no note has used for the grace period are removed (daily).
  const cardCache = createCardCache({
    root: path.dirname(BLOG_DIR),
    pagesDir: BLOG_DIR,
    withSource,
  });
  const stopCardCache =
    process.env.NOTES_CARD_CACHE_SWEEP === '0'
      ? () => {}
      : cardCache.schedule();
  const github = createGitHubService({
    saveAvatar: (bytes) => saveHashedFile('_github', bytes, 'webp'),
  });
  const leetcode = createLeetCodeService({
    endpoint: process.env.LEETCODE_ENDPOINT || undefined,
  });
  const leetcodeImporter = createLeetCodeImporter({
    store,
    leetcode,
  });
  const twitter = createTwitterService({
    generate: ai.generate,
    saveAvatar: (bytes) => saveTwitterFile(bytes, 'webp'),
    saveMedia: saveTwitterFile,
  });
  const workspaces = createWorkspaceRegistry(path.dirname(BLOG_DIR));
  const blueprints = createBlueprintService({
    store,
    workspaceRegistry: workspaces,
  });
  // AI chats are private MDX files next to pages/, never part of the blog.
  const chats = createChatStore(path.join(path.dirname(BLOG_DIR), 'chats'), {
    withSource,
  });
  // Forced checkpoint before an AI write; its id lets the chat undo exactly it.
  const aiCheckpoint = async (page) =>
    (await checkpoint(page, { force: true })) ??
    (await history.list(page.id))[0]?.id ??
    null;
  // Shallow clones for the AI's repo tools; runtime cache, never versioned.
  const repoCache = createRepoCache({
    dir: path.join(path.dirname(BLOG_DIR), 'repo-cache'),
  });
  const repoTools = createRepoTools({
    settings: () => ai.settings(),
    cache: repoCache,
  });
  // Rendered diagrams wait here (private, runtime) until inserted into a note.
  const diagramStore = createDiagramStore({
    dir: path.join(path.dirname(BLOG_DIR), 'ai-diagrams'),
  });
  const diagramTools = createDiagramTools({
    settings: () => ai.settings(),
    store: diagramStore,
    repoTools,
  });
  /**
   * Copies a pending diagram into the page's folder as
   * diagrams/<slug>.archify.html and .archify.json; returns the block.
   */
  async function placeDiagram(id, postPath) {
    const pending = await diagramStore.get(id);
    return withSource(async () => {
      const page = await store.read(postPath);
      if (page.frontmatter?.locked)
        throw new ContentError('這篇筆記已鎖定，請先解除鎖定', 409);
      const { assetDir, markdownPrefix } = getAssetLocation({
        postPath: page.path,
      });
      if (
        !assetDir.startsWith(`${BLOG_DIR}${path.sep}`) &&
        assetDir !== BLOG_DIR
      )
        throw new ContentError('附件路徑無效', 400);
      const directory = path.join(assetDir, 'diagrams');
      const slug = `${
        slugifyFileName(String(pending.meta.title ?? ''))
          .replace(/[^\p{L}\p{N}-]+/gu, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 48) || 'diagram'
      }-${pending.meta.id.slice(0, 8)}`;
      const html = await writeAttachment(
        BLOG_DIR,
        directory,
        `${slug}.archify.html`,
        pending.html
      );
      const json = await writeAttachment(
        BLOG_DIR,
        directory,
        `${slug}.archify.json`,
        pending.candidate
      );
      const props = {
        src: `${markdownPrefix}diagrams/${html}`,
        candidate: `${markdownPrefix}diagrams/${json}`,
        title: String(pending.meta.title ?? ''),
        type: String(pending.meta.type ?? ''),
        repo: String(pending.meta.repo ?? ''),
        commit: String(pending.meta.commit ?? ''),
        date: String(pending.meta.date ?? ''),
      };
      return {
        page,
        props,
        mdx: writeComponent(componentByName('ArchifyDiagram'), props),
      };
    });
  }
  /**
   * 重新產生 an archify block: the inline AI gets its saved candidate (from
   * the page's own folder only) and redraws it at the repo's current HEAD.
   */
  async function regeneratePayload(request) {
    const page = await store.read(String(request?.path ?? ''));
    const candidate = String(request?.candidate ?? '');
    const repo = String(request?.repo ?? '').trim();
    if (!repo || repo.length > 500)
      throw new ContentError('這張圖沒有來源 repository', 400);
    if (!candidate.endsWith('.archify.json') || /^[a-z]+:|^\//i.test(candidate))
      throw new ContentError('圖表來源檔無效', 400);
    const relative = path.posix.normalize(
      path.posix.join(path.posix.dirname(page.path), candidate)
    );
    if (relative.startsWith('../'))
      throw new ContentError('圖表來源檔無效', 400);
    const file = await resolveInside(BLOG_DIR, relative);
    const text = await readFile(file, 'utf8');
    if (text.length > 200_000) throw new ContentError('圖表來源檔過大', 413);
    JSON.parse(text);
    return {
      instruction: `用 archify 重新產生這張圖：repository ${repo} 可能已更新。請以目前 HEAD 重新 inspect_repo，必要時 read_repo_file 核對來源行號，沿用 <target> 中舊 candidate 的圖表類型與結構，只更新有變動的部分，再以 repo「${repo}」呼叫 render_diagram。`,
      kind: 'block',
      target: text,
      pageId: page.id,
      refreshRepos: true,
    };
  }
  const agent = createChatAgent({
    repoTools,
    diagramTools,
    complete: ai.complete,
    completeStream: ai.completeStream,
    notes: store,
    chats,
    noteTools: createNoteTools({
      root: BLOG_DIR,
      store,
      save: async (payload) =>
        (await withSource(() => reliableSave.execute(payload))).post,
      checkpoint: aiCheckpoint,
      activity: {
        writing: (turnId, pageId) => presence.aiWriting(turnId, pageId),
        done: async (turnId, changes) => {
          presence.aiDone(turnId);
          return commitAiChanges(changes, 'ai');
        },
      },
    }),
  });
  /** With 「AI 修改後自動提交」 on, commits the notes an answer changed. */
  async function commitAiChanges(changes, verb) {
    if (!changes.length || (await ai.settings()).commitEdits !== true) return;
    const ids = new Set(changes.map((change) => change.pageId));
    const notes = (await store.list()).filter((page) => ids.has(page.id));
    const titles = [
      ...new Set(changes.map((change) => change.title).filter(Boolean)),
    ];
    return commitWorkspace(
      notes,
      `${verb}: ${titles.slice(0, 3).join('、')}${titles.length > 3 ? ` 等 ${titles.length} 篇` : ''}`,
      { failure: 'AI 已修改筆記，但未能自動提交到工作區 Git' }
    );
  }
  // Edits from Git, other editors or other tabs reach open windows over SSE.
  const watcher = createWorkspaceWatcher(path.dirname(BLOG_DIR), {
    pages: path.basename(BLOG_DIR),
    readBatch: (operation) => withWorkspaceSource(BLOG_DIR, operation),
  });
  const deltas = createNoteDeltas();
  const streams = new Set();
  /**
   * One event stream per tab carries both file changes and, for the page
   * the tab shows, who else is viewing it: browsers allow only 6 HTTP/1.1
   * connections per server, so two streams per tab made a third tab hang.
   */
  const eventStreams = new Map();
  const inbox = createInbox({ store, save: (payload) => savePost(payload) });
  const databases = createDatabases({
    store,
    operationsDirectory: path.join(
      path.dirname(BLOG_DIR),
      'operations',
      'databases'
    ),
    save: (payload) => savePost(payload),
    // New rows only: nothing to checkpoint and no old titles to follow.
    saveMany: async (payloads) => {
      for (const workspaceId of new Set(
        payloads.map((payload) => payload.frontmatter.workspaceId)
      ))
        await workspaces.require(workspaceId);
      return (await store.createMany(payloads)).map(detail);
    },
  });
  const daily = createDailyNotes({
    store,
    save: (payload) => savePost(payload),
  });
  // Derived from MDX on demand; only pages whose revision changed are parsed.
  const pageIndex = createPageIndex({ list: () => store.list() });
  const presence = createWorkspacePresence();
  const closeEvents = () => {
    stopCardCache();
    presence.close();
    for (const stream of streams) stream.end();
    streams.clear();
    watcher.close();
    deltas.clear();
  };
  const finance = createFinanceApi(path.dirname(BLOG_DIR), store, workspaces);
  const publications = createPublicationStore(publicationsRoot, {
    notesRoot: BLOG_DIR,
  });
  // Only a server on the repository's own workspace and publications may
  // deploy; test and verification servers use temporary directories.
  const repoRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
  const deployer =
    deploy &&
    path.resolve(BLOG_DIR) === path.join(repoRoot, 'workspace', 'pages') &&
    path.resolve(publicationsRoot) ===
      path.join(repoRoot, 'workspace', 'publications', 'blog')
      ? createBlogDeployer({
          root: repoRoot,
          manifest: () => publications.manifest(),
        })
      : null;
  deployer?.resume().catch(() => {});
  const autoCommit = commitOnPublish ?? Boolean(deployer);
  /**
   * One workspace commit per publish: the published note, its attachment
   * folder and the publication files it changed. Built from HEAD plus only
   * these paths, so other staged or unsaved work is never included. A
   * failure never undoes the publish; it is reported to the panel.
   */
  const commitPublication = (page, verb, title) =>
    commitWorkspace(
      page ? [page] : [],
      `${verb}: ${title || page?.path || 'Blog'}`,
      {
        publications: true,
        failure: '已發布，但未能自動提交到工作區 Git',
      }
    );
  /**
   * Commits the given notes (file and attachment folder) and, for a
   * publish, the publication snapshot to the workspace repository.
   */
  async function commitWorkspace(
    notes,
    message,
    { publications: withPublications = false, failure }
  ) {
    const workspaceRoot = path.dirname(BLOG_DIR);
    const scope = [
      path.relative(workspaceRoot, publicationsRoot),
      ...notes.flatMap((page) => [
        path.join(path.basename(BLOG_DIR), page.path),
        path.join(path.basename(BLOG_DIR), page.path.replace(/\.mdx?$/, '')),
      ]),
    ].map((value) => value.split(path.sep).join('/'));
    let raw;
    try {
      raw = (
        await promisify(execFile)(
          'git',
          [
            'status',
            '--porcelain=v1',
            '-z',
            '--untracked-files=all',
            '--no-renames',
            '--',
            ...scope,
          ],
          { cwd: workspaceRoot, maxBuffer: 16 * 1024 * 1024 }
        )
      ).stdout;
    } catch {
      return {
        state: 'unavailable',
        message: '工作區不是 Git repository，未自動提交。',
      };
    }
    // Only publish content: never lock databases or temporary writes, even
    // when a repository lacks the ignore rules for them.
    const [publicationScope, ...noteScope] = scope;
    const paths = raw
      .split('\0')
      .filter(Boolean)
      .map((entry) => entry.slice(3))
      .filter((value) =>
        value.startsWith(`${publicationScope}/`)
          ? withPublications &&
            /^(manifest\.json|(snapshots|assets)\/[^/]+)$/.test(
              value.slice(publicationScope.length + 1)
            )
          : noteScope.some(
              (prefix) => value === prefix || value.startsWith(`${prefix}/`)
            ) && !/(^|\/)\.[^/]*\.(tmp|sqlite(-\w+)?)$/.test(value)
      );
    if (!paths.length) return { state: 'unchanged' };
    if (paths.length > 100)
      return {
        state: 'skipped',
        message: `這次變更 ${paths.length} 個檔案，超過自動提交上限；請在 Git 面板分批提交。`,
      };
    try {
      const plan = await git.prepareCommit(paths);
      const result = await git.applyCommit({
        id: plan.id,
        token: plan.token,
        message,
      });
      return { state: 'committed', commit: result.commit, files: paths.length };
    } catch (cause) {
      return {
        state: 'failed',
        message: `${failure}：${cause?.message ?? cause}`,
      };
    }
  }
  const rawTrashOperations = createTrashOperations({ store, publications });
  const trashReview = createTrashReview({ store, publications });
  const trackedTrashOperations = createTrashRecovery({
    directory: path.join(path.dirname(BLOG_DIR), 'operations', 'trash'),
    store,
    publications,
    operations: rawTrashOperations,
  });
  const reviewedPurge = async (target, workspaceId) => {
    try {
      await trashReview.guard('purge', target, workspaceId);
      return await trackedTrashOperations.purge(target, workspaceId);
    } catch (error) {
      return {
        ...target,
        ok: false,
        state: 'failed',
        message:
          error instanceof ContentError
            ? error.message
            : '無法核對確認內容，請重試。',
        status: error.status ?? 500,
        purgedIds: [],
        retryTargets: [target],
      };
    }
  };
  const trashOperations = {
    ...trackedTrashOperations,
    move: async (target) => {
      await trashReview.guard('move', target);
      return trackedTrashOperations.move(target);
    },
    purge: reviewedPurge,
    empty: (payload) => rawTrashOperations.empty(payload, reviewedPurge),
  };
  const sendTrashResult = (res, result) =>
    sendJson(res, result.ok ? 200 : 409, {
      kind: 'trash-operation-v1',
      ...result,
      ...(!result.ok
        ? { error: '回收操作尚未全部完成，請檢查逐項結果後重試。' }
        : {}),
    });
  const reliableSave = createReliableNoteSave({
    directory: path.join(path.dirname(BLOG_DIR), 'operations', 'saves'),
    baseDirectory: path.dirname(BLOG_DIR),
    store,
    save: (payload) => savePost(payload),
  });
  const detail = (post) => ({
    ...post,
    previewUrl: `/preview?page=${encodeURIComponent(post.id)}`,
  });
  const walkPosts = async () => {
    const manifest = await publications.manifest();
    return (await store.list()).map((post) => ({
      ...detail(post),
      published: Boolean(manifest.entries[post.id]),
    }));
  };
  const readPost = async (value) => detail(await store.read(value));
  // Parsed page links by page id and revision; rebuilt lazily after edits.
  const backlinkCache = new Map();
  const linkRenames = createLinkRenameOperations({
    directory: path.join(path.dirname(BLOG_DIR), 'operations', 'link-renames'),
    store,
    checkpoint,
  });
  const savePost = async (payload) => {
    if (hasUnresolvedOfflineReferences(payload.markdown))
      throw new ContentError(
        '離線附件尚未完成，請先上傳並核對附件，再儲存正文。',
        409
      );
    const previous = payload.revision ? await store.read(payload.path) : null;
    await workspaces.require(
      payload.frontmatter?.workspaceId ?? previous?.workspaceId ?? 'personal'
    );
    if (previous) await checkpoint(previous);
    const result = await linkRenames.save(payload, previous);
    deltas.remember(previous, detail(result.post));
    return {
      ...detail(result.post),
      retitledLinks: result.retitledLinks,
      ...(result.linkRenamePending ? { linkRenamePending: true } : {}),
    };
  };
  const gitRestore = createGitNoteRestore({
    git,
    store,
    notesRoot: BLOG_DIR,
    checkpoint,
    save: (payload) => reliableSave.execute(payload),
  });

  function getAssetLocation(payload) {
    const rawPostPath =
      typeof payload.postPath === 'string' && payload.postPath.length > 0
        ? payload.postPath
        : `${slugifyFileName(payload.slug || payload.title || 'untitled')}.mdx`;
    const scopedPath =
      store.workspaceLayout && !payload.postPath
        ? `${validWorkspaceId(payload.workspaceId) ? payload.workspaceId : 'personal'}/${titleFileName(payload.title || 'untitled')}.mdx`
        : rawPostPath;
    const { relativePath } = resolvePostPath(scopedPath);
    const ext = path.extname(relativePath);
    const postDir = path.dirname(relativePath);
    const postBase = path.basename(relativePath, ext);

    if (postBase === 'index') {
      return {
        assetDir: path.resolve(BLOG_DIR, postDir),
        markdownPrefix: postDir === '.' ? '' : '',
      };
    }

    return {
      assetDir: path.resolve(BLOG_DIR, postDir, postBase),
      markdownPrefix:
        postDir === '.'
          ? `${normalizeAssetUrlPart(postBase)}/`
          : `${normalizeAssetUrlPart(postBase)}/`,
    };
  }

  async function uploadImage(payload) {
    if (store.workspaceLayout && payload.postPath)
      payload = {
        ...payload,
        postPath: (await store.read(payload.postPath)).path,
      };
    let fileNameInput = String(payload.fileName ?? '');
    const file = {
      name: fileNameInput,
      type: typeof payload.mimeType === 'string' ? payload.mimeType : '',
    };
    let mimeType = imageFileMime(file);
    const heif = isHeifImage(file);
    if (!heif && !SUPPORTED_IMAGE_TYPES.has(mimeType)) {
      throw new Error('Only image uploads are supported');
    }

    const base64 = typeof payload.data === 'string' ? payload.data : '';
    let buffer = Buffer.from(base64, 'base64');
    if (buffer.byteLength === 0) {
      throw new Error('Missing upload data');
    }
    if (buffer.byteLength > MAX_UPLOAD_BYTES) {
      throw new Error('Image is larger than 12MB');
    }
    if (heif) {
      buffer = await heifToJpeg(buffer);
      if (buffer.byteLength > MAX_UPLOAD_BYTES)
        throw new ContentError(
          'HEIC／HEIF 轉換後超過 12 MB，請縮小照片後再試。',
          413
        );
      fileNameInput = `${path.parse(fileNameInput).name || 'image'}.jpg`;
      mimeType = 'image/jpeg';
    }
    const fallbackExt = SUPPORTED_IMAGE_TYPES.get(mimeType);
    if (
      !SUPPORTED_IMAGE_EXTENSIONS.has(path.extname(fileNameInput).toLowerCase())
    )
      fileNameInput = `${path.parse(fileNameInput).name || 'image'}${fallbackExt}`;

    const { assetDir, markdownPrefix } = getAssetLocation(payload);
    if (!assetDir.startsWith(`${BLOG_DIR}${path.sep}`)) {
      throw new Error('Upload path escapes blog content directory');
    }

    const cleanName = sanitizeAssetFileName(fileNameInput, fallbackExt);
    const fileName = await writeAttachment(
      BLOG_DIR,
      assetDir,
      cleanName,
      buffer
    );
    const fullPath = path.join(assetDir, fileName);

    return {
      fileName,
      url: `${markdownPrefix}${fileName}`,
      path: path.relative(BLOG_DIR, fullPath).split(path.sep).join('/'),
    };
  }

  /** Any attachment, sent as the raw request body, into the page's folder. */
  async function uploadFile(req, payload) {
    const extension = path.extname(String(payload.name ?? '')).toLowerCase();
    if (!ATTACHMENT_EXTENSIONS.has(extension))
      throw new ContentError(
        `不支援的檔案類型${extension ? `（${extension}）` : ''}`,
        415
      );
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_FILE_BYTES)
        throw new ContentError(
          `檔案超過 ${MAX_FILE_BYTES / 1024 / 1024} MB 上限`,
          413
        );
      chunks.push(chunk);
    }
    if (!size) throw new ContentError('檔案是空的', 400);
    return withSource(async () => {
      if (store.workspaceLayout && payload.postPath)
        payload = {
          ...payload,
          postPath: (await store.read(payload.postPath)).path,
        };
      const { assetDir, markdownPrefix } = getAssetLocation(payload);
      if (!assetDir.startsWith(`${BLOG_DIR}${path.sep}`))
        throw new ContentError('Upload path escapes blog content directory');
      const fileName = await writeAttachment(
        BLOG_DIR,
        assetDir,
        sanitizeAssetFileName(payload.name, extension, 'file'),
        Buffer.concat(chunks)
      );
      const fullPath = path.join(assetDir, fileName);
      return {
        fileName,
        name: String(payload.name),
        size,
        kind: attachmentKind(extension),
        url: `${markdownPrefix}${fileName}`,
        path: path.relative(BLOG_DIR, fullPath).split(path.sep).join('/'),
      };
    });
  }

  const handle = async (req, res, next) => {
    if (!req.url) {
      next();
      return;
    }

    const url = new URL(req.url, 'http://localhost');
    const aliases = {
      '/api/workspace/pages': '/api/cms/posts',
      '/api/workspace/page': '/api/cms/post',
    };
    url.pathname =
      aliases[url.pathname] ||
      url.pathname.replace(/^\/api\/workspace\//, '/api/cms/');
    if (url.pathname.startsWith('/api/cms/') && req.method !== 'GET') {
      const origin = req.headers.origin;
      if (
        origin &&
        origin !== `http://${req.headers.host}` &&
        origin !== `https://${req.headers.host}`
      ) {
        sendJson(res, 403, {
          error: 'Cross-origin writes are not allowed',
        });
        return;
      }
    }

    try {
      if (
        url.pathname === '/api/cms/finance/receipts/upload' &&
        req.method === 'POST'
      ) {
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 10 * 1024 * 1024)
            throw new ContentError('收據檔案超過 10 MB', 413);
          chunks.push(chunk);
        }
        sendJson(
          res,
          200,
          await withSource(() =>
            finance.uploadReceipt(url, Buffer.concat(chunks))
          )
        );
        return;
      }
      if (url.pathname === '/api/cms/finance/receipt' && req.method === 'GET') {
        const { bytes, type } = await withSource(() =>
          finance.readReceipt(url)
        );
        res.writeHead(200, {
          'Content-Type': type,
          'Cache-Control': 'private, max-age=31536000, immutable',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(bytes);
        return;
      }
      if (
        url.pathname === '/api/cms/finance/receipts/delete' &&
        req.method === 'POST'
      ) {
        const payload = JSON.parse(await getRequestBody(req));
        sendJson(
          res,
          200,
          await withSource(() => finance.removeReceipt(payload))
        );
        return;
      }
      if (/^\/api\/cms\/finance(?:\/|$)/.test(url.pathname)) {
        res.setHeader('Cache-Control', 'no-store');
        const payload =
          req.method === 'POST' ? JSON.parse(await getRequestBody(req)) : {};
        if (!['GET', 'POST'].includes(req.method))
          throw new ContentError('Method not allowed', 405);
        sendJson(
          res,
          200,
          await withSource(() => finance.handle(url, req.method, payload))
        );
        return;
      }
      if (
        url.pathname === '/api/cms/publication-preview' &&
        req.method === 'POST'
      ) {
        const payload = JSON.parse(await getRequestBody(req));
        const page = await store.read(payload.path);
        if (page.revision !== payload.revision)
          throw new ContentError('請先儲存最新文章再預覽發布內容', 409);
        const state = await publications.status(page);
        const metadata = projectMetadata(
          page,
          payload.settings ?? {},
          state.publication?.metadata ?? {}
        );
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, {
          summary: articleSummaryDetails(metadata, page.markdown),
        });
        return;
      }
      if (url.pathname === '/api/cms/settings' && req.method === 'GET') {
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, await ai.settings());
        return;
      }
      if (url.pathname === '/api/cms/settings' && req.method === 'POST') {
        res.setHeader('Cache-Control', 'no-store');
        const payload = JSON.parse(await getRequestBody(req));
        sendJson(res, 200, await withSource(() => ai.save(payload)));
        return;
      }
      if (url.pathname === '/api/cms/ai/archify' && req.method === 'GET') {
        res.setHeader('Cache-Control', 'no-store');
        const found = await diagramTools.archify();
        sendJson(
          res,
          200,
          found.found
            ? {
                found: true,
                path: found.path,
                version: found.version,
                source: found.source,
              }
            : { found: false }
        );
        return;
      }
      // A pending diagram's HTML, sandboxed like every HTML attachment.
      if (url.pathname === '/api/cms/ai/diagram' && req.method === 'GET') {
        const pending = await diagramStore.get(url.searchParams.get('id'));
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', HTML_SANDBOX_CSP);
        res.setHeader('Cache-Control', 'no-store');
        res.end(pending.html);
        return;
      }
      if (
        url.pathname === '/api/cms/ai/diagram/save' &&
        req.method === 'POST'
      ) {
        const payload = JSON.parse(await getRequestBody(req));
        const placed = await placeDiagram(payload.id, payload.path);
        sendJson(res, 200, { mdx: placed.mdx, props: placed.props });
        return;
      }
      if (url.pathname === '/api/cms/ai/repo-cache' && req.method === 'GET') {
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, await repoCache.info());
        return;
      }
      if (
        url.pathname === '/api/cms/ai/repo-cache/clear' &&
        req.method === 'POST'
      ) {
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, await repoCache.clear());
        return;
      }
      if (url.pathname === '/api/cms/ai/tags' && req.method === 'POST') {
        const controller = new AbortController();
        const cancel = () => controller.abort();
        res.on('close', cancel);
        res.setHeader('Cache-Control', 'no-store');
        try {
          sendJson(
            res,
            200,
            await suggestPageTags(
              (tagPayload, signal) =>
                ai.generate({ ...tagPayload, tier: 'fast' }, signal),
              JSON.parse(await getRequestBody(req)),
              controller.signal
            )
          );
        } finally {
          res.off('close', cancel);
        }
        return;
      }
      if (url.pathname === '/api/cms/ai/summary' && req.method === 'POST') {
        const controller = new AbortController();
        const cancel = () => controller.abort();
        res.on('close', cancel);
        res.setHeader('Cache-Control', 'no-store');
        try {
          sendJson(
            res,
            200,
            await generatePageSummary(
              store,
              (summaryPayload, signal) =>
                ai.generate({ ...summaryPayload, tier: 'fast' }, signal),
              JSON.parse(await getRequestBody(req)),
              controller.signal
            )
          );
        } finally {
          res.off('close', cancel);
        }
        return;
      }
      // Inline AI: a read-only agent answer streamed as SSE for the editor's preview.
      if (url.pathname === '/api/cms/ai/inline' && req.method === 'POST') {
        let payload = JSON.parse((await getRequestBody(req)) || '{}');
        if (payload.regenerate)
          payload = await regeneratePayload(payload.regenerate);
        const controller = new AbortController();
        const cancel = () => controller.abort();
        res.on('close', cancel);
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-store',
          Connection: 'keep-alive',
        });
        const emit = (event) => {
          if (!res.writableEnded)
            res.write(`data: ${JSON.stringify(event)}\n\n`);
        };
        try {
          const result = await agent.inline(payload, controller.signal, emit);
          emit({ type: 'done', ...result });
        } catch (error) {
          emit({
            type: 'error',
            error: error instanceof Error ? error.message : String(error),
            code: error?.code,
          });
        } finally {
          res.off('close', cancel);
          if (!res.writableEnded) res.end();
        }
        return;
      }
      if (
        ['/api/cms/ai', '/api/cms/ai/test', '/api/cms/ai/twitter'].includes(
          url.pathname
        ) &&
        req.method === 'POST'
      ) {
        const payload = JSON.parse(await getRequestBody(req));
        const controller = new AbortController();
        const cancel = () => controller.abort();
        res.on('close', cancel);
        res.setHeader('Cache-Control', 'no-store');
        try {
          sendJson(
            res,
            200,
            url.pathname.endsWith('/twitter')
              ? await twitter.importPost(payload, controller.signal)
              : await ai.generate(
                  url.pathname.endsWith('/test')
                    ? payload
                    : await resolveAiContext(store, payload),
                  controller.signal,
                  url.pathname.endsWith('/test')
                )
          );
        } finally {
          res.off('close', cancel);
        }
        return;
      }
      if (url.pathname === '/api/cms/ai/models' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        const controller = new AbortController();
        const cancel = () => controller.abort();
        res.on('close', cancel);
        res.setHeader('Cache-Control', 'no-store');
        try {
          sendJson(res, 200, await ai.listModels(payload, controller.signal));
        } finally {
          res.off('close', cancel);
        }
        return;
      }
      if (url.pathname === '/api/cms/workspaces' && req.method === 'GET') {
        sendJson(res, 200, {
          workspaces: await workspaces.list(),
          noteLayout: store.workspaceLayout ? 'workspace' : 'flat',
        });
        return;
      }
      if (url.pathname === '/api/cms/workspaces' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        sendJson(res, 201, {
          workspace: await withSource(() => workspaces.create(payload.name)),
        });
        return;
      }
      // A workspace's own settings: which feature packs it offers.
      if (
        url.pathname === '/api/cms/workspaces/settings' &&
        req.method === 'POST'
      ) {
        const payload = JSON.parse(await getRequestBody(req));
        if (!Array.isArray(payload.features))
          throw new ContentError('features must be a list');
        const features = workspaceFeatures(payload.features);
        if (features.length !== new Set(payload.features).size)
          throw new ContentError('Unknown workspace feature');
        sendJson(res, 200, {
          workspace: await withSource(() =>
            workspaces.update(String(payload.id), { features })
          ),
        });
        return;
      }
      if (url.pathname === '/api/cms/blueprints' && req.method === 'GET') {
        sendJson(res, 200, {
          blueprints: blueprints.list(),
        });
        return;
      }
      if (
        url.pathname === '/api/cms/blueprints/plan' &&
        req.method === 'POST'
      ) {
        const payload = JSON.parse(await getRequestBody(req));
        sendJson(res, 200, {
          plan: blueprints.plan(payload),
        });
        return;
      }
      if (
        url.pathname === '/api/cms/blueprints/apply' &&
        req.method === 'POST'
      ) {
        const payload = JSON.parse(await getRequestBody(req));
        const result = await withSource(() => blueprints.apply(payload.plan));
        sendJson(res, 201, {
          workspace: result.workspace,
          createdPages: result.createdPages.map(detail),
        });
        return;
      }
      if (
        url.pathname === '/api/cms/blueprints/export' &&
        req.method === 'POST'
      ) {
        const payload = JSON.parse(await getRequestBody(req));
        sendJson(res, 200, {
          blueprint: await withSource(() =>
            blueprints.exportWorkspace(payload)
          ),
        });
        return;
      }
      if (
        (url.pathname === '/api/cms/notion/plan' ||
          url.pathname === '/api/workspace/notion/plan') &&
        req.method === 'POST'
      ) {
        const { zipBuffer } = await parseZipUpload(req);
        const plan = await planNotionImport(zipBuffer);
        sendJson(res, 200, { plan });
        return;
      }
      if (
        (url.pathname === '/api/cms/notion/apply' ||
          url.pathname === '/api/workspace/notion/apply') &&
        req.method === 'POST'
      ) {
        const { zipBuffer, options } = await parseZipUpload(req);
        const queryOptions = Object.fromEntries(url.searchParams);
        const result = await withSource(() =>
          applyNotionImport(store, databases, zipBuffer, {
            targetDirectory: BLOG_DIR,
            workspaceId:
              options.workspaceId || queryOptions.workspace || 'blog',
            ...options,
            ...queryOptions,
          })
        );
        sendJson(res, 200, { result });
        return;
      }
      if (url.pathname === '/api/cms/transfer' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        await workspaces.require(payload.workspaceId);
        sendJson(res, 200, { post: detail(await store.transfer(payload)) });
        return;
      }
      if (url.pathname === '/api/cms/history' && req.method === 'GET') {
        const page = await store.read(url.searchParams.get('path'));
        sendJson(res, 200, { versions: await history.list(page.id) });
        return;
      }
      if (url.pathname === '/api/cms/history/version' && req.method === 'GET') {
        const page = await store.read(url.searchParams.get('path'));
        sendJson(res, 200, {
          version: await history.read(page.id, url.searchParams.get('id')),
        });
        return;
      }
      if (
        url.pathname === '/api/cms/history/restore' &&
        req.method === 'POST'
      ) {
        const payload = JSON.parse(await getRequestBody(req));
        const page = await store.read(payload.path);
        if (page.revision !== payload.revision)
          throw new ContentError('Note changed. Reload before restoring.', 409);
        const version = await history.read(page.id, payload.id);
        // The current text is kept as a checkpoint, so restoring is undoable.
        await checkpoint(page, { force: true });
        const title =
          typeof version.frontmatter.title === 'string'
            ? version.frontmatter.title
            : page.frontmatter.title;
        const result = await linkRenames.save(
          {
            path: page.path,
            revision: page.revision,
            frontmatter: { title },
            markdown: version.markdown,
          },
          page
        );
        sendJson(res, 200, { post: detail(result.post) });
        return;
      }
      if (url.pathname === '/api/cms/mentions' && req.method === 'GET') {
        // Pages that name this page without linking to it.
        const target = await store.read(url.searchParams.get('path'));
        const linked = new Set(await pageIndex.linksTo(target.id));
        const title = String(target.frontmatter.title ?? '').trim();
        const mentions = [];
        if (title && title !== '未命名筆記')
          for (const page of await store.list()) {
            if (page.deletedAt || page.id === target.id || linked.has(page.id))
              continue;
            const format = page.path.endsWith('.md') ? 'md' : 'mdx';
            const [first] = findTitleMentions(page.markdown, title, format);
            if (!first) continue;
            const line = page.markdown.lastIndexOf('\n', first.offset) + 1;
            const end = page.markdown.indexOf('\n', first.offset);
            mentions.push({
              id: page.id,
              title: page.title,
              path: page.path,
              revision: page.revision,
              workspaceId: page.workspaceId,
              offset: first.offset,
              text: first.text,
              excerpt: excerpt(
                page.markdown.slice(line, end < 0 ? undefined : end).trim(),
                first.text
              ),
            });
          }
        sendJson(res, 200, {
          targetId: target.id,
          mentions: mentions.slice(0, 50),
        });
        return;
      }
      if (url.pathname === '/api/cms/mentions/link' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        const page = await store.read(payload.path);
        if (payload.revision !== page.revision)
          throw new ContentError('頁面已變更，請重新整理', 409);
        sendJson(res, 200, {
          post: await savePost({
            path: page.path,
            revision: page.revision,
            frontmatter: {},
            markdown: linkMention(
              page.markdown,
              Number(payload.offset),
              String(payload.text ?? ''),
              String(payload.targetId ?? ''),
              page.path.endsWith('.md') ? 'md' : 'mdx'
            ),
          }),
        });
        return;
      }
      if (url.pathname === '/api/cms/backlinks' && req.method === 'GET') {
        const page = await store.read(url.searchParams.get('path'));
        sendJson(
          res,
          200,
          backlinks(page.id, await store.list(), backlinkCache)
        );
        return;
      }
      if (url.pathname === '/api/cms/publication' && req.method === 'GET') {
        sendJson(
          res,
          200,
          await publications.status(
            await store.read(url.searchParams.get('path'))
          )
        );
        return;
      }
      if (
        ['/api/cms/publish', '/api/cms/unpublish'].includes(url.pathname) &&
        req.method === 'POST'
      ) {
        const payload = JSON.parse(await getRequestBody(req));
        const result = await withSource(async () => {
          const page = await store.read(payload.path);
          if (
            !url.pathname.endsWith('/unpublish') &&
            page.revision !== payload.revision
          )
            throw new ContentError(
              'Note changed. Reload before publishing.',
              409
            );
          if (
            !url.pathname.endsWith('/unpublish') &&
            (await workspaces.require(page.workspaceId)).publication !== 'blog'
          )
            throw new ContentError(
              'Move this page to the Blog workspace before publishing'
            );
          if (
            !url.pathname.endsWith('/unpublish') &&
            typeof page.frontmatter.aiSummary === 'string' &&
            page.frontmatter.aiSummary.trim() &&
            summaryFreshness(
              page.markdown,
              page.frontmatter.aiSummary,
              page.frontmatter.aiSummarySource
            ) !== 'current'
          ) {
            throw new ContentError(
              '摘要來源未知或正文已變更，請先檢查並確認沿用摘要。',
              409
            );
          }
          return url.pathname.endsWith('/unpublish')
            ? await publications.withdraw(page.id, payload.publicationRevision)
            : await publications.publish(
                page,
                payload.settings || {},
                payload.publicationRevision
              );
        });
        const unpublish = url.pathname.endsWith('/unpublish');
        const published = await store.read(payload.path).catch(() => null);
        const commit = autoCommit
          ? await commitPublication(
              unpublish ? null : published,
              unpublish ? 'unpublish' : 'publish',
              result?.publication?.metadata?.title ??
                published?.frontmatter?.title
            )
          : null;
        // Publishing means public: put this manifest on the site.
        const deployment = deployer ? await deployer.request() : null;
        sendJson(res, 200, { ...result, deployment, commit });
        return;
      }
      if (url.pathname === '/api/cms/deploy' && deployer) {
        res.setHeader('Cache-Control', 'no-store');
        if (req.method === 'GET') {
          sendJson(
            res,
            200,
            await deployer.status(url.searchParams.get('page') ?? undefined)
          );
          return;
        }
        if (req.method === 'POST') {
          sendJson(res, 200, await deployer.retry());
          return;
        }
      }
      if (
        url.pathname === '/preview/publication' &&
        req.method === 'GET' &&
        renderPreview
      ) {
        const hash = url.searchParams.get('snapshot');
        const saved = await publications.snapshot({ snapshot: hash });
        if (saved.pageId !== url.searchParams.get('page'))
          throw new ContentError('Snapshot page does not match', 404);
        const projected = rewritePublishedAssets(saved);
        const manifest = await publications.manifest();
        const links = Object.fromEntries(
          Object.entries(manifest.entries).map(([id, entry]) => [
            id,
            `/preview/publication?page=${encodeURIComponent(id)}&snapshot=${entry.snapshot}`,
          ])
        );
        res.setHeader('Cache-Control', 'no-store');
        sendHtml(
          res,
          200,
          await renderPreview(
            {
              path: saved.sourcePath,
              markdown: projected.markdown,
              frontmatter: projected.metadata,
            },
            { root: BLOG_DIR, snapshot: { hash, links } }
          )
        );
        return;
      }
      if (
        url.pathname === '/api/cms/publication-asset' &&
        req.method === 'GET'
      ) {
        const hash = url.searchParams.get('snapshot');
        const saved = await publications.snapshot({ snapshot: hash });
        const asset = saved.assets.find(
          (item) => publishedAssetPath(item) === url.searchParams.get('asset')
        );
        if (!asset)
          throw new ContentError('Snapshot attachment not found', 404);
        const root = await realpath(publicationsRoot);
        const file = path.resolve(root, asset.blob);
        if (
          !file.startsWith(root + path.sep) ||
          (await realpath(file)) !== file
        )
          throw new ContentError('Invalid snapshot attachment', 403);
        const bytes = await readFile(file);
        if (createHash('sha256').update(bytes).digest('hex') !== asset.digest)
          throw new ContentError('Corrupt snapshot attachment', 409);
        const extension = path.extname(file).toLowerCase();
        res.setHeader(
          'Content-Type',
          MIME_TYPES[extension] || 'application/octet-stream'
        );
        res.setHeader('X-Content-Type-Options', 'nosniff');
        if (sandboxed(extension))
          res.setHeader('Content-Security-Policy', HTML_SANDBOX_CSP);
        if (!INLINE(extension))
          res.setHeader('Content-Disposition', 'attachment');
        res.setHeader('Accept-Ranges', 'bytes');
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
        if (range && (range[1] || range[2])) {
          const size = bytes.length;
          const start = range[1]
            ? Number(range[1])
            : Math.max(0, size - Number(range[2]));
          const end =
            range[1] && range[2]
              ? Math.min(Number(range[2]), size - 1)
              : size - 1;
          if (start >= size || start > end) {
            res.statusCode = 416;
            res.setHeader('Content-Range', `bytes */${size}`);
            res.end();
            return;
          }
          res.statusCode = 206;
          res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
          res.setHeader('Content-Length', end - start + 1);
          res.end(bytes.subarray(start, end + 1));
          return;
        }
        res.setHeader('Cache-Control', 'no-store');
        res.end(bytes);
        return;
      }
      if (url.pathname === '/api/cms/offline-page' && req.method === 'GET') {
        const matches = (await store.list()).filter(
          (page) => page.id === url.searchParams.get('id')
        );
        if (matches.length > 1)
          throw new ContentError('筆記識別碼重複，無法下載離線副本。', 409);
        const summary = matches[0];
        if (!summary || summary.deletedAt)
          throw new ContentError('Page not found', 404);
        const page = await store.read(summary.path);
        if (page.id !== summary.id)
          throw new ContentError('筆記位置已變更，請重新下載。', 409);
        let html = null;
        try {
          // Only this saved page. Do not snapshot linked databases or finance.
          html = renderPreview
            ? await renderPreview(page, { root: BLOG_DIR })
            : null;
        } catch {
          // Unsupported MDX remains readable as its original source.
        }
        const current = await store.read(summary.path);
        if (current.revision !== page.revision)
          throw new ContentError('筆記已變更，請重新下載離線副本。', 409);
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, { post: detail(page), html });
        return;
      }
      if (
        url.pathname === '/preview' &&
        req.method === 'GET' &&
        renderPreview
      ) {
        const pageId = url.searchParams.get('page');
        const summary = (await store.list()).find((page) => page.id === pageId);
        if (!summary) throw new ContentError('Page not found', 404);
        const previewed = await store.read(summary.path);
        // Header fields come from the metadata a publish now would store, so
        // saved publish settings (date, title, tags…) show as they will go out.
        const state = await publications.status(previewed);
        const published = (state.publication ?? state.previousPublication)
          ?.metadata;
        const metadata = projectMetadata(previewed, {}, published ?? {});
        sendHtml(
          res,
          200,
          // The private preview shows every row of linked database views.
          await renderPreview(
            {
              ...previewed,
              frontmatter: { ...previewed.frontmatter, ...metadata },
              markdown: await snapshotDatabaseViews(previewed.markdown, {
                store,
                include: () => true,
              }),
            },
            {
              store,
              root: BLOG_DIR,
              finance,
            }
          )
        );
        return;
      }
      if (url.pathname === '/api/cms/assets' && req.method === 'GET') {
        const root = await realpath(BLOG_DIR);
        const target = path.resolve(root, url.searchParams.get('path') || '');
        if (
          !target.startsWith(`${root}${path.sep}`) ||
          path
            .relative(root, target)
            .split(path.sep)
            .some((part) => part.startsWith('.')) ||
          (await realpath(target)) !== target ||
          /\.mdx?$/.test(target)
        )
          throw new ContentError('Invalid attachment', 403);
        const extension = path.extname(target).toLowerCase();
        res.setHeader(
          'Content-Type',
          MIME_TYPES[extension] || 'application/octet-stream'
        );
        res.setHeader('X-Content-Type-Options', 'nosniff');
        if (sandboxed(extension))
          res.setHeader('Content-Security-Policy', HTML_SANDBOX_CSP);
        // Documents, archives and code download instead of opening here.
        if (!INLINE(extension))
          res.setHeader(
            'Content-Disposition',
            `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(target))}`
          );
        const bytes = await readFile(target);
        // Video players (Safari in particular) need byte ranges to play and seek.
        res.setHeader('Accept-Ranges', 'bytes');
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
        if (range && (range[1] || range[2])) {
          const size = bytes.length;
          const start = range[1]
            ? Number(range[1])
            : Math.max(0, size - Number(range[2]));
          const end =
            range[1] && range[2]
              ? Math.min(Number(range[2]), size - 1)
              : size - 1;
          if (start >= size || start > end) {
            res.statusCode = 416;
            res.setHeader('Content-Range', `bytes */${size}`);
            res.end();
            return;
          }
          res.statusCode = 206;
          res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
          res.end(bytes.subarray(start, end + 1));
          return;
        }
        res.end(bytes);
        return;
      }
      if (
        (['/cms', '/cms/', '/app', '/app/'].includes(url.pathname) ||
          (serveRoot && url.pathname === '/')) &&
        req.method === 'GET'
      ) {
        const html = await htmlProvider();
        sendHtml(res, 200, html);
        return;
      }

      if (
        url.pathname === '/api/cms/publication-check' &&
        req.method === 'GET'
      ) {
        const active = await publications.active();
        const ids = new Set(active.map((entry) => entry.pageId));
        const issues = [];
        for (const entry of active)
          for (const id of pageLinks(entry.data.markdown))
            if (!ids.has(id))
              issues.push(`${entry.exportPath}: unpublished link ${id}`);
        sendJson(res, 200, {
          publicCount: active.length,
          privateCount: (await store.list()).filter((page) => !ids.has(page.id))
            .length,
          issues,
        });
        return;
      }

      if (url.pathname === '/api/cms/presence' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        const pages = await store.list();
        if (
          !pages.some((page) => page.id === payload?.pageId && !page.deletedAt)
        )
          throw new ContentError('找不到這篇筆記。', 404);
        const { streamId, ...beat } = payload;
        const result = presence.heartbeat(beat);
        // Presence for this page travels on the tab's own event stream.
        const stream =
          typeof streamId === 'string' ? eventStreams.get(streamId) : undefined;
        if (stream) {
          const closing = beat.state === 'closed';
          if (
            closing
              ? stream.pageId === beat.pageId
              : stream.pageId !== beat.pageId
          ) {
            stream.unsubscribe?.();
            stream.unsubscribe = undefined;
            stream.pageId = null;
          }
          if (!closing && !stream.unsubscribe)
            try {
              stream.unsubscribe = presence.subscribe(beat.pageId, (snapshot) =>
                stream.res.write(
                  `event: presence\ndata: ${JSON.stringify(snapshot)}\n\n`
                )
              );
              stream.pageId = beat.pageId;
            } catch {
              // Too many watchers: the heartbeat still counts; no live list.
            }
        }
        sendJson(res, 200, result);
        return;
      }
      if (url.pathname === '/api/cms/presence/events' && req.method === 'GET') {
        const pageId = url.searchParams.get('pageId');
        if (
          !(await store.list()).some(
            (page) => page.id === pageId && !page.deletedAt
          )
        )
          throw new ContentError('找不到這篇筆記。', 404);
        let initial;
        const unsubscribe = presence.subscribe(pageId, (snapshot) => {
          const event = `event: presence\ndata: ${JSON.stringify(snapshot)}\n\n`;
          if (res.headersSent) res.write(event);
          else initial = event;
        });
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-store',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });
        res.write(`retry: 3000\n\n${initial}`);
        const ping = setInterval(() => res.write(': ping\n\n'), 25000);
        streams.add(res);
        res.on('close', () => {
          clearInterval(ping);
          unsubscribe();
          streams.delete(res);
        });
        return;
      }
      if (url.pathname === '/api/cms/events' && req.method === 'GET') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-store',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });
        const streamId = randomUUID();
        const stream = { res, pageId: null, unsubscribe: undefined };
        eventStreams.set(streamId, stream);
        res.write(
          `retry: 3000\n\nevent: hello\ndata: ${JSON.stringify({ streamId })}\n\n`
        );
        const unsubscribe = watcher.subscribe((changes) =>
          res.write(
            `event: change\ndata: ${JSON.stringify(deltas.forStream(changes, stream.pageId))}\n\n`
          )
        );
        const ping = setInterval(() => res.write(': ping\n\n'), 25000);
        streams.add(res);
        res.on('close', () => {
          clearInterval(ping);
          unsubscribe();
          stream.unsubscribe?.();
          eventStreams.delete(streamId);
          streams.delete(res);
        });
        return;
      }
      if (url.pathname === '/api/cms/database' && req.method === 'GET') {
        res.setHeader('Cache-Control', 'no-store');
        sendJson(
          res,
          200,
          await databases.get(url.searchParams.get('id') ?? '')
        );
        return;
      }
      if (url.pathname === '/api/cms/database/csv' && req.method === 'GET') {
        const { title, csv } = await databases.exportCsv(
          url.searchParams.get('id') ?? '',
          url.searchParams.get('view') ?? ''
        );
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${title}.csv`)}`,
        });
        res.end(csv);
        return;
      }
      if (url.pathname === '/api/cms/database' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        await workspaces.require(payload.workspaceId);
        sendJson(res, 201, { post: await databases.create(payload) });
        return;
      }
      if (
        url.pathname.startsWith('/api/cms/database/') &&
        req.method === 'POST'
      ) {
        const payload = JSON.parse(await getRequestBody(req));
        const action = url.pathname.slice('/api/cms/database/'.length);
        const result =
          action === 'row'
            ? await databases.addRow(payload.id, payload)
            : action === 'cell'
              ? await databases.setCell(payload)
              : action === 'schema'
                ? await databases.changeSchema(payload.id, payload.action ?? {})
                : action === 'import'
                  ? await databases.importCsv(payload.id, payload.csv)
                  : action === 'review'
                    ? await databases.reviewOperation(
                        payload.id,
                        payload.operationId
                      )
                    : null;
        if (!result) throw new ContentError('Not found', 404);
        sendJson(res, 200, { post: result });
        return;
      }
      if (url.pathname === '/api/cms/bookmark' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        sendJson(res, 200, { bookmark: await bookmarks.preview(payload.url) });
        return;
      }
      if (url.pathname === '/api/cms/github' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        sendJson(res, 200, await github.preview(payload.url));
        return;
      }
      if (url.pathname === '/api/cms/card-cache' && req.method === 'GET') {
        sendJson(res, 200, await cardCache.report());
        return;
      }
      if (url.pathname === '/api/cms/card-cache' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        sendJson(res, 200, await cardCache.configure(payload));
        return;
      }
      if (
        url.pathname === '/api/cms/card-cache/sweep' &&
        req.method === 'POST'
      ) {
        sendJson(res, 200, await cardCache.sweep());
        return;
      }
      if (
        (url.pathname === '/api/cms/leetcode/daily' ||
          url.pathname === '/api/workspace/leetcode/daily') &&
        (req.method === 'GET' || req.method === 'POST')
      ) {
        const daily = await leetcode.fetchDailyProblem();
        sendJson(res, 200, daily);
        return;
      }
      if (url.pathname === '/api/cms/leetcode' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        sendJson(res, 200, {
          question: await leetcode.fetchQuestion(
            payload.url || payload.slug || ''
          ),
        });
        return;
      }
      if (
        url.pathname === '/api/cms/leetcode/import' &&
        req.method === 'POST'
      ) {
        const payload = JSON.parse(await getRequestBody(req));
        const result = await withSource(() =>
          leetcodeImporter.importQuestion(payload)
        );
        sendJson(res, 200, {
          post: detail(result.post),
          question: result.question,
          targetDatabase: detail(result.targetDatabase),
          alreadyExisted: result.alreadyExisted,
        });
        return;
      }
      if (url.pathname === '/api/cms/leetcode/run' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        const runResult = await runCodeAgainstCases({
          lang: payload.lang || 'javascript',
          code: payload.code || '',
          cases: payload.cases || [],
          timeoutMs: payload.timeoutMs || 2000,
        });
        sendJson(res, 200, runResult);
        return;
      }
      if (url.pathname === '/api/cms/inbox' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        await workspaces.require(payload.workspaceId);
        sendJson(res, 200, {
          post: await inbox.add(payload.workspaceId, payload.text),
        });
        return;
      }
      if (url.pathname === '/api/cms/daily' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        await workspaces.require(payload.workspaceId);
        const { page, created } = await daily.open(
          payload.workspaceId,
          String(payload.day ?? '')
        );
        sendJson(res, created ? 201 : 200, { post: detail(page), created });
        return;
      }
      if (url.pathname === '/api/cms/daily/month' && req.method === 'GET') {
        const workspaceId = url.searchParams.get('workspace') ?? '';
        await workspaces.require(workspaceId);
        sendJson(res, 200, {
          days: await daily.month(
            workspaceId,
            url.searchParams.get('month') ?? ''
          ),
        });
        return;
      }
      if (url.pathname === '/api/cms/index/tasks' && req.method === 'GET') {
        const workspaceId = url.searchParams.get('workspace') ?? '';
        if (workspaceId) await workspaces.require(workspaceId);
        sendJson(res, 200, {
          tasks: await pageIndex.tasks({
            workspaceId,
            includeDone: url.searchParams.get('done') === '1',
          }),
        });
        return;
      }
      if (url.pathname === '/api/cms/index/task' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        const page = await store.read(payload.path);
        if (payload.revision && payload.revision !== page.revision)
          throw new ContentError('頁面已變更，請重新整理', 409);
        sendJson(res, 200, {
          post: await savePost({
            path: page.path,
            revision: page.revision,
            frontmatter: {},
            markdown: toggleTaskLine(
              page.markdown,
              Number(payload.line),
              payload.checked === true,
              String(payload.text ?? '')
            ),
          }),
        });
        return;
      }
      if (url.pathname === '/api/cms/index/page' && req.method === 'GET') {
        const facts = await pageIndex.page(url.searchParams.get('id') ?? '');
        if (!facts) throw new ContentError('Document not found', 404);
        sendJson(res, 200, facts);
        return;
      }
      if (url.pathname === '/api/cms/chats' && req.method === 'GET') {
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, { chats: await chats.list() });
        return;
      }
      if (url.pathname === '/api/cms/chats' && req.method === 'POST') {
        const payload = JSON.parse((await getRequestBody(req)) || '{}');
        sendJson(res, 201, {
          chat: await chats.create(
            typeof payload.title === 'string' ? payload.title.trim() : ''
          ),
        });
        return;
      }
      if (url.pathname === '/api/cms/chat' && req.method === 'GET') {
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, {
          chat: await chats.read(url.searchParams.get('id')),
        });
        return;
      }
      if (url.pathname.startsWith('/api/cms/chat/') && req.method === 'POST') {
        const payload = JSON.parse((await getRequestBody(req)) || '{}');
        const action = url.pathname.slice('/api/cms/chat/'.length);
        if (action === 'rename') {
          sendJson(res, 200, {
            chat: await chats.rename(payload.id, payload.title ?? ''),
          });
          return;
        }
        if (action === 'delete') {
          await chats.remove(payload.id);
          sendJson(res, 200, { ok: true });
          return;
        }
        if (action === 'stream') {
          const scope = typeof payload.scope === 'string' ? payload.scope : '';
          if (scope) await workspaces.require(scope);
          const controller = new AbortController();
          const cancel = () => controller.abort();
          res.on('close', cancel);
          // The server setting decides; a request can only ask for less.
          const allowEdits =
            (await ai.settings()).allowEdits === true &&
            payload.mode !== 'suggest';
          const options = {
            scope,
            retry: payload.retry === true,
            allowEdits,
            activePageId:
              typeof payload.activePageId === 'string'
                ? payload.activePageId
                : '',
            selection:
              typeof payload.selection === 'string' ? payload.selection : '',
            pageIds: Array.isArray(payload.pageIds)
              ? payload.pageIds.filter((id) => typeof id === 'string')
              : [],
          };
          res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-store',
            Connection: 'keep-alive',
          });
          const emit = (event) => {
            if (!res.writableEnded)
              res.write(`data: ${JSON.stringify(event)}\n\n`);
          };
          try {
            const chat = await agent.send(
              payload.id,
              payload.text,
              options,
              controller.signal,
              emit
            );
            emit({ type: 'done', chat });
          } catch (error) {
            emit({
              type: 'error',
              error: error instanceof Error ? error.message : String(error),
              code: error?.code,
            });
          } finally {
            res.off('close', cancel);
            if (!res.writableEnded) res.end();
          }
          return;
        }
        if (action === 'revert') {
          // 復原 an AI change, or a proposal the user applied.
          const { item: change, type } = await agent.undoable(
            payload.id,
            payload.changeId ?? payload.proposalId
          );
          if (change.status !== 'applied')
            throw new ContentError(
              type === 'proposal'
                ? '這項修改尚未套用或已復原'
                : '這項修改已還原',
              409
            );
          const page = (await store.list()).find(
            (item) => item.id === change.pageId && !item.deletedAt
          );
          if (!page) throw new ContentError('找不到這篇筆記', 404);
          if (page.revision !== change.revision)
            throw new ContentError(
              '這篇筆記在 AI 修改後又有變更，無法直接還原；請從「版本紀錄」選擇版本。',
              409
            );
          if (change.kind === 'create') {
            const result = await withSource(() =>
              trashOperations.move({
                id: page.id,
                path: page.path,
                revision: page.revision,
              })
            );
            if (!result.ok)
              throw new ContentError('無法移到垃圾桶，請稍後再試', 409);
          } else {
            if (!change.before)
              throw new ContentError('找不到修改前的版本', 409);
            const version = await history.read(page.id, change.before);
            const frontmatter = {};
            for (const key of change.fields ?? [])
              frontmatter[key] = version.frontmatter[key] ?? null;
            await checkpoint(page, { force: true });
            await withSource(() =>
              reliableSave.execute({
                requestId: randomUUID(),
                path: page.path,
                revision: page.revision,
                frontmatter,
                markdown: version.markdown,
              })
            );
          }
          const chat =
            type === 'proposal'
              ? await agent.settleApplied(payload.id, change.id, {
                  status: 'reverted',
                })
              : await agent.settleChange(payload.id, change.id, {
                  status: 'reverted',
                });
          await commitAiChanges([change], 'ai-revert');
          sendJson(res, 200, { chat });
          return;
        }
        if (action === 'dismiss') {
          sendJson(res, 200, {
            chat: await agent.settle(payload.id, payload.proposalId, {
              status: 'dismissed',
            }),
          });
          return;
        }
        if (action === 'apply') {
          const proposal = await agent.proposal(payload.id, payload.proposalId);
          if (proposal.status !== 'pending')
            throw new ContentError('這個建議已處理過', 409);
          const live = async (id) =>
            (await store.list()).find(
              (item) => item.id === id && !item.deletedAt
            );
          let saved;
          // The version before the change, so 復原 can restore exactly it.
          let before = null;
          if (proposal.kind === 'edit' || proposal.kind === 'properties') {
            const listed = await live(proposal.pageId);
            if (!listed) throw new ContentError('找不到要修改的筆記', 404);
            const page = await store.read(listed.path);
            if (page.frontmatter?.locked)
              throw new ContentError('這篇筆記已鎖定，請先解除鎖定', 409);
            if (page.revision !== proposal.revision)
              throw new ContentError(
                '筆記在 AI 提出修改後已變更，請請 AI 依最新內容重新修改',
                409
              );
            const markdown =
              proposal.kind === 'edit'
                ? String(proposal.markdown ?? '')
                : page.markdown;
            if (proposal.kind === 'edit')
              checkAiMdx(
                page.markdown,
                markdown,
                page.path.endsWith('.md') ? 'md' : 'mdx'
              );
            before = await aiCheckpoint(page);
            saved = (
              await withSource(() =>
                reliableSave.execute({
                  requestId: randomUUID(),
                  path: page.path,
                  revision: page.revision,
                  frontmatter: proposal.frontmatter ?? {},
                  markdown,
                })
              )
            ).post;
          } else if (proposal.kind === 'diagram') {
            const page = await live(proposal.pageId);
            if (!page) throw new ContentError('找不到要插入圖表的筆記', 404);
            const placed = await placeDiagram(proposal.diagram?.id, page.path);
            const current = await store.read(page.path);
            before = await aiCheckpoint(current);
            saved = await savePost({
              path: current.path,
              revision: current.revision,
              frontmatter: {},
              markdown: `${current.markdown.trimEnd()}\n\n${placed.mdx}\n`,
            });
          } else if (proposal.kind === 'append') {
            const page = await live(proposal.pageId);
            if (!page) throw new ContentError('找不到要補充的筆記', 404);
            before = await aiCheckpoint(page);
            saved = await savePost({
              path: page.path,
              revision: page.revision,
              frontmatter: {},
              markdown: `${page.markdown.trimEnd()}\n\n${safeMdx(proposal.markdown)}\n`,
            });
          } else {
            const workspaceId =
              typeof payload.workspaceId === 'string' && payload.workspaceId
                ? payload.workspaceId
                : 'personal';
            // Checked MDX from create_note keeps its components.
            if (proposal.checked)
              checkAiMdx('', String(proposal.markdown ?? ''));
            // New pages from chat are private like any other new page.
            saved = await savePost({
              frontmatter: {
                title: proposal.title,
                workspaceId,
                date: localDay(),
                published: false,
              },
              markdown: `${proposal.checked ? String(proposal.markdown ?? '').trim() : safeMdx(proposal.markdown)}\n`,
            });
          }
          const chat = await agent.settle(payload.id, payload.proposalId, {
            status: 'applied',
            pageId: saved.id,
            path: saved.path,
            revision: saved.revision,
            ...(before ? { before } : {}),
          });
          await commitAiChanges(
            [
              {
                ...proposal,
                pageId: saved.id,
                title: saved.title || proposal.title,
              },
            ],
            'ai'
          );
          sendJson(res, 200, { post: saved, chat });
          return;
        }
      }

      if (url.pathname === '/api/cms/posts' && req.method === 'GET') {
        const workspaceId = url.searchParams.get('workspace');
        if (workspaceId) await workspaces.require(workspaceId);
        const id = url.searchParams.get('id');
        const omitAt = url.searchParams.get('omitMarkdownAt');
        sendJson(res, 200, {
          posts: (await walkPosts())
            .filter(
              (post) =>
                (!workspaceId || post.workspaceId === workspaceId) &&
                (!id || post.id === id)
            )
            .map((post) => {
              if (id && omitAt === post.revision) {
                const { markdown: _markdown, ...metadata } = post;
                return metadata;
              }
              return post;
            }),
        });
        return;
      }

      if (url.pathname === '/api/cms/post' && req.method === 'GET') {
        const id = url.searchParams.get('id');
        if (id) {
          const matches = (await store.list()).filter((post) => post.id === id);
          if (!matches.length)
            throw new ContentError('找不到這篇筆記，可能已永久刪除。', 404);
          if (matches.length !== 1)
            throw new ContentError('筆記識別碼重複，請先檢查檔案。', 409);
          const post = await readPost(matches[0].path);
          if (post.id !== id)
            throw new ContentError('筆記位置已變更，請重新讀取。', 409);
          sendJson(res, 200, { post });
          return;
        }
        const postPath = url.searchParams.get('path');
        if (!postPath) {
          sendJson(res, 400, { error: 'Missing path query parameter' });
          return;
        }
        sendJson(res, 200, { post: await readPost(postPath) });
        return;
      }

      if (url.pathname === '/api/cms/git/status' && req.method === 'GET') {
        sendJson(res, 200, {
          ...(await git.status()),
          pending: await git.pendingCommits(),
        });
        return;
      }
      if (url.pathname === '/api/cms/git/prepare' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        sendJson(res, 200, await git.prepareCommit(payload.paths));
        return;
      }
      if (
        url.pathname === '/api/cms/git/remote/plans' &&
        req.method === 'GET'
      ) {
        sendJson(res, 200, {
          plans: await git.remotePlans({
            includeCancelled: url.searchParams.get('includeCancelled') === '1',
          }),
        });
        return;
      }
      if (
        url.pathname === '/api/cms/git/remote/prepare' &&
        req.method === 'POST'
      ) {
        const payload = JSON.parse(await getRequestBody(req));
        sendJson(res, 200, await git.prepareRemote(payload.operation, payload));
        return;
      }
      if (
        url.pathname === '/api/cms/git/remote/check' &&
        req.method === 'POST'
      ) {
        sendJson(
          res,
          200,
          await git.checkRemotePlan(JSON.parse(await getRequestBody(req)))
        );
        return;
      }
      if (
        url.pathname === '/api/cms/git/remote/fetch' &&
        req.method === 'POST'
      ) {
        sendJson(
          res,
          200,
          await git.applyRemoteFetch(JSON.parse(await getRequestBody(req)))
        );
        return;
      }
      if (
        url.pathname === '/api/cms/git/remote/recover-fetch' &&
        req.method === 'POST'
      ) {
        sendJson(
          res,
          200,
          await git.recoverRemoteFetch(JSON.parse(await getRequestBody(req)))
        );
        return;
      }
      if (
        url.pathname === '/api/cms/git/remote/push' &&
        req.method === 'POST'
      ) {
        sendJson(
          res,
          200,
          await git.applyRemotePush(JSON.parse(await getRequestBody(req)))
        );
        return;
      }
      if (
        url.pathname === '/api/cms/git/remote/recover-push' &&
        req.method === 'POST'
      ) {
        sendJson(
          res,
          200,
          await git.recoverRemotePush(JSON.parse(await getRequestBody(req)))
        );
        return;
      }
      if (
        req.method === 'POST' &&
        url.pathname.startsWith('/api/cms/git/remote/')
      ) {
        const action = url.pathname.slice('/api/cms/git/remote/'.length);
        const handlers = new Map([
          ['setup-preview', git.prepareRemoteSetup],
          ['setup', git.applyRemoteSetup],
          ['upstream-preview', git.prepareRemoteUpstream],
          ['upstream', git.applyRemoteUpstream],
          ['create-branch', git.applyRemoteCreateBranch],
        ]);
        const handler = handlers.get(action);
        if (handler) {
          const payload = JSON.parse(await getRequestBody(req));
          if (!payload || typeof payload !== 'object' || Array.isArray(payload))
            throw new ContentError('無效的 Git 設定要求。', 400);
          sendJson(res, 200, await handler(payload));
          return;
        }
      }
      if (
        url.pathname === '/api/cms/git/remote/pull' &&
        req.method === 'POST'
      ) {
        sendJson(
          res,
          200,
          await git.applyRemotePull(JSON.parse(await getRequestBody(req)))
        );
        return;
      }
      if (
        url.pathname === '/api/cms/git/remote/recover-pull' &&
        req.method === 'POST'
      ) {
        sendJson(
          res,
          200,
          await git.recoverRemotePull(JSON.parse(await getRequestBody(req)))
        );
        return;
      }
      if (
        url.pathname === '/api/cms/git/remote/review-push' &&
        req.method === 'POST'
      ) {
        sendJson(
          res,
          200,
          await git.reviewRemotePush(JSON.parse(await getRequestBody(req)))
        );
        return;
      }
      if (
        req.method === 'POST' &&
        [
          '/api/cms/git/remote/cleanup-preview',
          '/api/cms/git/remote/cleanup',
        ].includes(url.pathname)
      ) {
        const payload = JSON.parse(await getRequestBody(req));
        sendJson(
          res,
          200,
          await (url.pathname.endsWith('/cleanup-preview')
            ? git.prepareRemoteCleanup(payload)
            : git.applyRemoteCleanup(payload))
        );
        return;
      }
      if (
        url.pathname === '/api/cms/git/remote/cancel' &&
        req.method === 'POST'
      ) {
        sendJson(
          res,
          200,
          await git.cancelRemotePlan(JSON.parse(await getRequestBody(req)))
        );
        return;
      }
      if (
        url.pathname === '/api/cms/git/restore/prepare' &&
        req.method === 'POST'
      ) {
        sendJson(
          res,
          200,
          await gitRestore.prepare(JSON.parse(await getRequestBody(req)))
        );
        return;
      }
      if (
        url.pathname === '/api/cms/git/restore/apply' &&
        req.method === 'POST'
      ) {
        const payload = JSON.parse(await getRequestBody(req));
        const result = await withSource(() => gitRestore.apply(payload));
        sendJson(res, 200, { ...result, post: detail(result.post) });
        return;
      }
      if (url.pathname === '/api/cms/git/apply' && req.method === 'POST') {
        sendJson(
          res,
          200,
          await git.applyCommit(JSON.parse(await getRequestBody(req)))
        );
        return;
      }
      if (url.pathname === '/api/cms/git/recover' && req.method === 'POST') {
        sendJson(
          res,
          200,
          await git.recoverCommit(JSON.parse(await getRequestBody(req)))
        );
        return;
      }
      if (url.pathname === '/api/cms/git/dismiss' && req.method === 'POST') {
        sendJson(
          res,
          200,
          await git.dismissCommit(JSON.parse(await getRequestBody(req)))
        );
        return;
      }
      if (url.pathname === '/api/cms/git/file' && req.method === 'GET') {
        const value = url.searchParams.get('file');
        sendJson(res, 200, {
          ...(await git.diff(value)),
          ...(await git.history(value)),
        });
        return;
      }
      if (url.pathname === '/api/cms/git/commit' && req.method === 'GET') {
        sendJson(
          res,
          200,
          await git.commitDiff(
            url.searchParams.get('file'),
            url.searchParams.get('id')
          )
        );
        return;
      }
      if (url.pathname === '/api/cms/git/page' && req.method === 'GET') {
        const value = await git.pagePath(
          url.searchParams.get('path'),
          url.searchParams.get('id')
        );
        sendJson(res, 200, {
          ...(await git.diff(value)),
          ...(await git.history(value)),
        });
        return;
      }
      if (url.pathname === '/api/cms/link-renames' && req.method === 'GET') {
        const workspaceId = url.searchParams.get('workspace');
        await workspaces.require(workspaceId);
        sendJson(res, 200, { items: await linkRenames.list(workspaceId) });
        return;
      }
      if (
        url.pathname === '/api/cms/link-renames/review' &&
        req.method === 'POST'
      ) {
        const payload = JSON.parse(await getRequestBody(req));
        await workspaces.require(payload.workspaceId);
        const pending = await linkRenames.list(payload.workspaceId);
        if (
          !pending.some(
            (item) => item.id === payload.id && item.ownerId === payload.pageId
          )
        )
          throw new ContentError(
            '待核對紀錄已變更或不屬於此工作區，請重新讀取。',
            409
          );
        sendJson(
          res,
          200,
          await linkRenames.review(payload.pageId, payload.id)
        );
        return;
      }
      if (url.pathname === '/api/cms/save' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        const { value: result, durations } = await timeNoteSave(() =>
          reliableSave.execute(payload)
        );
        res.setHeader('Server-Timing', noteTimingHeader(durations));
        sendJson(res, 200, { ...result, post: detail(result.post) });
        return;
      }

      if (url.pathname === '/api/cms/post' && req.method === 'POST') {
        const body = await getRequestBody(req);
        const payload = body ? JSON.parse(body) : {};
        if (payload.requestId !== undefined) {
          const result = await reliableSave.execute(payload);
          sendJson(res, 200, { ...result, post: detail(result.post) });
        } else sendJson(res, 200, { post: await savePost(payload) });
        // Content watchers update public previews without reloading the workspace.
        return;
      }

      if (url.pathname === '/api/cms/trash/review' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        const review = await trashReview.prepare(payload);
        for (const group of review.groups)
          await workspaces.require(group.target.workspaceId);
        sendJson(res, 200, { review });
        return;
      }
      if (url.pathname === '/api/cms/trash/recovery' && req.method === 'GET') {
        const workspaceId = url.searchParams.get('workspace');
        await workspaces.require(workspaceId);
        sendJson(res, 200, { items: await trashOperations.list(workspaceId) });
        return;
      }
      if (
        [
          '/api/cms/trash/recovery/retry',
          '/api/cms/trash/recovery/dismiss',
        ].includes(url.pathname) &&
        req.method === 'POST'
      ) {
        const payload = JSON.parse(await getRequestBody(req));
        await workspaces.require(payload.workspaceId);
        const result = url.pathname.endsWith('/retry')
          ? await withSource(() => trashOperations.retry(payload))
          : await withSource(() => trashOperations.dismiss(payload));
        sendJson(res, result.ok ? 200 : 409, result);
        return;
      }

      if (url.pathname === '/api/cms/trash' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        const result = await withSource(() => trashOperations.move(payload));
        sendTrashResult(res, { ...result, post: detail(result.post) });
        return;
      }
      if (url.pathname === '/api/cms/restore' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        const result = await withSource(() => trashOperations.restore(payload));
        sendJson(res, result.ok ? 200 : 409, {
          ...result,
          ...(result.post ? { post: detail(result.post) } : {}),
        });
        return;
      }
      if (url.pathname === '/api/cms/purge' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        const result = await withSource(() => trashOperations.purge(payload));
        sendTrashResult(res, {
          ok: result.ok,
          purged: result.purgedIds.length,
          results: [result],
        });
        return;
      }
      if (url.pathname === '/api/cms/trash/empty' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        await workspaces.require(payload.workspaceId);
        sendTrashResult(
          res,
          await withSource(() => trashOperations.empty(payload))
        );
        return;
      }

      if (url.pathname === '/api/cms/move' && req.method === 'POST') {
        const payload = JSON.parse(await getRequestBody(req));
        sendJson(res, 200, { post: await store.move(payload) });
        return;
      }

      if (url.pathname === '/api/cms/upload/offline' && req.method === 'POST') {
        const id = url.searchParams.get('id');
        const digest = url.searchParams.get('digest');
        const extension = path
          .extname(url.searchParams.get('name') || '')
          .toLowerCase();
        if (
          !/^[a-zA-Z0-9_-]{1,128}$/.test(id || '') ||
          !/^[a-f0-9]{64}$/.test(digest || '')
        )
          throw new ContentError('Invalid offline attachment identity');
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
          const directory = path.join(BLOG_DIR, '_offline', id);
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
            url: `/blog/_offline/${id}/${name}`,
          };
        });
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, { file });
        return;
      }
      if (url.pathname === '/api/cms/upload/file' && req.method === 'POST') {
        sendJson(res, 200, {
          file: await uploadFile(req, Object.fromEntries(url.searchParams)),
        });
        return;
      }
      if (url.pathname === '/api/cms/upload' && req.method === 'POST') {
        const body = await getRequestBody(req);
        const payload = body ? JSON.parse(body) : {};
        sendJson(res, 200, {
          image: await withSource(() => uploadImage(payload)),
        });
        return;
      }

      if (url.pathname.startsWith('/api/cms/')) {
        sendNotFound(res);
        return;
      }
    } catch (error) {
      sendJson(res, error.status ?? 500, {
        error: error instanceof Error ? error.message : 'CMS request failed',
        ...(typeof error?.code === 'string' && error instanceof ContentError
          ? { code: error.code }
          : {}),
      });
      return;
    }

    next();
  };
  return {
    handle,
    store,
    publications,
    workspaces,
    finance: {
      autoSync: (options = {}) => withSource(() => finance.autoSync(options)),
    },
    closeEvents,
    close: () => {
      closeEvents();
      return finance.close();
    },
    html: getCmsHtml,
  };
}
