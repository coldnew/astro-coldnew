// @ts-check

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  componentByName,
  writeComponent,
} from '../../src/components/cms/component-registry.ts';
import { THEME_BOOT_SCRIPT } from '../../src/components/cms/theme.ts';
import { imageFileMime, isHeifImage } from '../../src/lib/image-files.ts';
import { hasUnresolvedOfflineReferences } from '../../src/lib/offline-attachment-refs.ts';
import { isPrivateWorkspace } from '../../src/lib/workspace-features.ts';
import { createAgentPageApi } from '../ai/agent-page-api.mjs';
import { createWorkerTools } from '../ai/agent-worker-client.mjs';
import { createAiService } from '../ai/ai-service.mjs';
import { createBrowserTools } from '../ai/browser-observation.mjs';
import { createChatAgent } from '../ai/chat-agent.mjs';
import { createNoteTools, resolveInside } from '../ai/chat-note-tools.mjs';
import { createChatStore } from '../ai/chat-store.mjs';
import { createAiRoutes } from '../api/ai-routes.mjs';
import { createAssetRoutes } from '../api/asset-routes.mjs';
import { createBackupRoutes } from '../api/backup-routes.mjs';
import { createCardRoutes } from '../api/card-routes.mjs';
import { createChatRoutes } from '../api/chat-routes.mjs';
import { createCompanionRoutes } from '../api/companion-routes.mjs';
import { createDailyRoutes } from '../api/daily-routes.mjs';
import { createDatabaseRoutes } from '../api/database-routes.mjs';
import { errorResponse } from '../api/error-response.mjs';
import { createFinanceRoutes } from '../api/finance-routes.mjs';
import { createGitRoutes } from '../api/git-routes.mjs';
import { createIndexRoutes } from '../api/index-routes.mjs';
import { parseJsonObject } from '../api/json-body.mjs';
import { createLeetcodeRoutes } from '../api/leetcode-routes.mjs';
import { createLinkRoutes } from '../api/link-routes.mjs';
import { createMoveRoutes } from '../api/move-routes.mjs';
import {
  createPageReadRoutes,
  createPageWriteRoutes,
} from '../api/page-routes.mjs';
import {
  createPublicationCheckRoutes,
  createPublicationPreviewRoutes,
  createPublicationRoutes,
} from '../api/publication-routes.mjs';
import { dispatchRoutes } from '../api/route-table.mjs';
import { createStreamRoutes } from '../api/stream-routes.mjs';
import { createTrashRoutes } from '../api/trash-routes.mjs';
import { createUploadRoutes } from '../api/upload-routes.mjs';
import { createWorkspaceRoutes } from '../api/workspace-routes.mjs';
import {
  ATTACHMENT_EXTENSIONS,
  attachmentKind,
} from '../content/attachment-types.mjs';
import { writeAttachment } from '../content/attachment-write.mjs';
import { createCardCache } from '../content/card-cache.mjs';
import { ContentError, createContentStore } from '../content/content-store.mjs';
import { createDailyNotes } from '../content/daily-notes.mjs';
import { createDatabases } from '../content/databases.mjs';
import { createDiagramStore } from '../content/diagram-store.mjs';
import { createDiagramTools } from '../content/diagram-tools.mjs';
import { createErrorLog } from '../content/error-log.mjs';
import { createGitNoteRestore } from '../content/git-note-restore.mjs';
import { heifToJpeg } from '../content/heif-image.mjs';
import { createInbox } from '../content/inbox.mjs';
import { createLinkRenameOperations } from '../content/link-rename-operations.mjs';
import { createNoteDeltas } from '../content/note-deltas.mjs';
import { createNoteHistory } from '../content/note-history.mjs';
import {
  stringifyNote,
  titleFileName,
  validWorkspaceId,
} from '../content/note-paths.mjs';
import { createPageIndex } from '../content/page-index.mjs';
import { createReliableNoteSave } from '../content/reliable-note-save.mjs';
import { createTrashOperations } from '../content/trash-operations.mjs';
import { createTrashRecovery } from '../content/trash-recovery.mjs';
import { createTrashReview } from '../content/trash-review.mjs';
import {
  TRANSCODE_EXTENSIONS,
  transcodeVideo,
} from '../content/video-transcode.mjs';
import { createFinanceApi } from '../finance/finance-api.mjs';
import { createBookmarkService } from '../integrations/bookmark-service.mjs';
import { createGitHubService } from '../integrations/github-service.mjs';
import { createLeetCodeImporter } from '../integrations/leetcode-importer.mjs';
import { createLeetCodeService } from '../integrations/leetcode-service.mjs';
import { createTwitterService } from '../integrations/twitter-service.mjs';
import { timeNotePhase } from '../lib/note-timing.mjs';
import { createBlogDeployer } from '../publish/blog-deploy.mjs';
import { createPublicationStore } from '../publish/publication-store.mjs';
import { createRepoCache, createRepoTools } from '../repo-access.mjs';
import { createBackupService } from './backup-schedule.mjs';
import { createDiaryNight } from './diary-night.mjs';
import { createBlueprintService } from './workspace-blueprints.mjs';
import { createWorkspaceGit } from './workspace-git.mjs';
import { pagesDir, publicationDir } from './workspace-paths.mjs';
import { createWorkspacePresence } from './workspace-presence.mjs';
import { createWorkspaceRegistry } from './workspace-registry.mjs';
import { withWorkspaceSource } from './workspace-transition.mjs';
import { createWorkspaceWatcher } from './workspace-watcher.mjs';

/** @import { IncomingMessage, ServerResponse } from 'node:http' */
/** @import { RouteServices } from '../api/route-services' */
/** @import { StoredPage } from '../content/note-types' */

/**
 * @param {{ root?: string, publicationsRoot?: string, htmlProvider?: () => Promise<string>, serveRoot?: boolean, renderPreview?: (...args: any[]) => Promise<string>, deploy?: boolean, commitOnPublish?: boolean, browserOrigin?: string, agentApiOrigin?: () => Promise<string>, agentApiToken?: string, logAgentTool?: (run: import('../ai/agent-tool-contract.mjs').ToolRun & { turnId: string }) => void, agentWorker?: { origin: string, token: string }, agentToolContracts?: Record<string, import('../ai/agent-tool-contract.mjs').ToolContract>, serverVersion?: () => import('../server-version.mjs').ServerVersion }} options
 */
export function createWorkspaceApi({
  root = pagesDir(),
  publicationsRoot = publicationDir(),
  htmlProvider,
  serveRoot = false,
  renderPreview,
  browserOrigin,
  agentApiOrigin,
  agentApiToken,
  // Each AI tool run (name, outcome, timing); servers log it.
  logAgentTool,
  agentToolContracts,
  // Repo, browser and archify tools run in this separate worker when set.
  agentWorker,
  // Servers pass true so publishing deploys the site; tests never deploy.
  deploy = false,
  // Commit each publish to the workspace repository. Defaults to on only for
  // the real workspace (same gate as deploying); tests opt in explicitly.
  commitOnPublish,
  // SRV01: the code version notes-server recorded at start.
  serverVersion,
} = {}) {
  const BLOG_DIR = path.resolve(root);
  // Beside pages/, outside the versioned files (workspace/.gitignore).
  const errorLog = createErrorLog(
    path.join(path.dirname(BLOG_DIR), 'logs', 'errors.jsonl')
  );
  /** @type {RouteServices['withSource']} */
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
  /**
   * @param {StoredPage} page
   * @param {{ force?: boolean }} [options]
   */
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
  // iPhone videos are large before conversion; what is stored is much smaller.
  const MAX_VIDEO_BYTES = 1024 * 1024 * 1024;

  /** @type {RouteServices['sendJson']} */
  function sendJson(res, status, payload) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(payload));
  }

  /** @type {RouteServices['sendHtml']} */
  function sendHtml(res, status, html) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(html);
  }

  /** @param {ServerResponse} res */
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

  /** @type {RouteServices['getRequestBody']} */
  function getRequestBody(req) {
    return new Promise((resolve, reject) => {
      let body = '';
      req.setEncoding('utf8');
      req.on('data', (/** @type {string} */ chunk) => {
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

  /**
   * A ZIP upload: raw bytes, or JSON with `zipBase64` and `options`.
   *
   * @param {IncomingMessage} req
   */
  async function parseZipUpload(req) {
    const contentType = req.headers['content-type'] || '';
    if (contentType.includes('application/json')) {
      const payload = parseJsonObject(await getRequestBody(req));
      if (!payload.zipBase64) {
        throw new ContentError('缺少 zipBase64 欄位', 400);
      }
      return {
        zipBuffer: Buffer.from(payload.zipBase64, 'base64'),
        options: payload.options || {},
      };
    }
    /** @type {Buffer[]} */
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

  /** @param {unknown} value */
  function normalizePostPath(value) {
    if (typeof value !== 'string' || value.length === 0) {
      throw new ContentError('缺少筆記路徑。', 400);
    }

    let decoded;
    try {
      decoded = decodeURIComponent(value);
    } catch {
      // A broken escape such as `%E0%A4%A` is a bad path, not a server error.
      throw new ContentError('筆記路徑無效。', 400);
    }
    if (path.isAbsolute(decoded) || decoded.includes('\0')) {
      throw new ContentError('筆記路徑無效。', 400);
    }

    const normalized = path.normalize(decoded);
    if (
      normalized.startsWith('..') ||
      normalized.includes(`${path.sep}..${path.sep}`)
    ) {
      throw new ContentError('筆記路徑無效。', 400);
    }

    const ext = path.extname(normalized);
    if (!SUPPORTED_EXTENSIONS.has(ext)) {
      throw new ContentError('筆記路徑必須以 .md 或 .mdx 結尾。', 400);
    }

    return normalized;
  }

  /** @param {unknown} value */
  function resolvePostPath(value) {
    const relativePath = normalizePostPath(value);
    const fullPath = path.resolve(BLOG_DIR, relativePath);

    if (!fullPath.startsWith(`${BLOG_DIR}${path.sep}`)) {
      throw new ContentError('筆記路徑超出筆記資料夾。', 400);
    }

    return { relativePath, fullPath };
  }

  /** @param {string} value */
  function slugifyFileName(value) {
    return value
      .trim()
      .toLowerCase()
      .replace(/[\\/:*?"<>|]+/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
  }

  /**
   * @param {string | undefined} value
   * @param {string} fallbackExt
   * @param {string} [fallbackName]
   */
  function sanitizeAssetFileName(value, fallbackExt, fallbackName = 'image') {
    const parsed = path.parse(value || '');
    const base =
      slugifyFileName(parsed.name || fallbackName)
        .replace(/\.+/g, '-')
        .slice(0, 80) || fallbackName;
    const ext = parsed.ext.toLowerCase() || fallbackExt;
    return `${base}${ext}`;
  }

  /** @param {string} value */
  function normalizeAssetUrlPart(value) {
    return value.split(path.sep).join('/');
  }

  const store = createContentStore(BLOG_DIR);
  const ai = createAiService(path.dirname(BLOG_DIR));
  /**
   * Content-addressed attachments: X media and bookmark images.
   *
   * @param {string} folder
   * @param {Buffer} bytes
   * @param {string} extension
   */
  const saveHashedFile = async (folder, bytes, extension) => {
    const directory = path.join(BLOG_DIR, folder);
    const name = `${createHash('sha256').update(bytes).digest('hex')}.${extension}`;
    await withSource(() =>
      writeAttachment(BLOG_DIR, directory, name, bytes, { deduplicate: true })
    );
    return `/blog/${folder}/${name}`;
  };
  /**
   * @param {Buffer} bytes
   * @param {string} [extension] webp or mp4
   */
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
    // chat-store passes only async operations; withSource resolves to what
    // their promise resolves to, as its `T` (a promise) does.
    withSource: /** @type {<T>(operation: () => T) => T} */ (withSource),
  });
  // Forced checkpoint before an AI write; its id lets the chat undo exactly it.
  /** @param {StoredPage} page */
  const aiCheckpoint = async (page) =>
    (await checkpoint(page, { force: true })) ??
    (await history.list(page.id))[0]?.id ??
    null;
  // Rendered diagrams wait here (private, runtime) until inserted into a note.
  const diagramStore = createDiagramStore({
    dir: path.join(path.dirname(BLOG_DIR), 'ai-diagrams'),
  });
  const worker = agentWorker
    ? createWorkerTools({
        origin: agentWorker.origin,
        token: agentWorker.token,
        settings: () => ai.settings(),
        diagramStore,
      })
    : null;
  // Without a worker: shallow clones in a runtime cache, never versioned.
  const repoCache =
    worker?.repoCache ??
    createRepoCache({
      dir: path.join(path.dirname(BLOG_DIR), 'repo-cache'),
    });
  const repoTools =
    worker?.repoTools ??
    createRepoTools({
      settings: () => ai.settings(),
      cache: /** @type {ReturnType<typeof createRepoCache>} */ (repoCache),
      denied: [path.dirname(BLOG_DIR)],
    });
  const diagramTools =
    worker?.diagramTools ??
    createDiagramTools({
      settings: () => ai.settings(),
      store: diagramStore,
      repoTools: /** @type {ReturnType<typeof createRepoTools>} */ (repoTools),
    });
  /**
   * Copies a pending diagram into the page's folder as
   * diagrams/<slug>.archify.html and .archify.json; returns the block.
   */
  /**
   * @param {unknown} id
   * @param {unknown} postPath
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
        mdx: writeComponent(
          // ArchifyDiagram is one of the registered components.
          /** @type {NonNullable<ReturnType<typeof componentByName>>} */ (
            componentByName('ArchifyDiagram')
          ),
          props
        ),
      };
    });
  }
  /**
   * 重新產生 an archify block: the inline AI gets its saved candidate (from
   * the page's own folder only) and redraws it at the repo's current HEAD.
   */
  /** @param {any} request parsed request body, read with String() */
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
  const agentPages =
    agentApiOrigin && agentApiToken
      ? createAgentPageApi({ origin: agentApiOrigin, token: agentApiToken })
      : null;
  const agent = createChatAgent({
    repoTools,
    browserTools:
      worker?.browserTools ??
      (browserOrigin
        ? createBrowserTools({ origin: browserOrigin })
        : undefined),
    diagramTools,
    logTool: logAgentTool,
    ...(agentToolContracts ? { toolContracts: agentToolContracts } : {}),
    complete: ai.complete,
    completeStream: ai.completeStream,
    notes: agentPages ?? store,
    privateWorkspaces: async () =>
      new Set(
        (await workspaces.list())
          .filter((item) => isPrivateWorkspace(item))
          .map((item) => item.id)
      ),
    chats,
    noteTools: createNoteTools({
      root: BLOG_DIR,
      store: agentPages ?? store,
      save: async (payload) =>
        (await withSource(() => reliableSave.execute(payload))).post,
      checkpoint: aiCheckpoint,
      ...(agentPages
        ? { saveWithCheckpoint: agentPages.saveWithCheckpoint }
        : {}),
      activity: {
        writing: (turnId, pageId) => presence.aiWriting(turnId, pageId),
        done: async (turnId, changes) => {
          presence.aiDone(turnId);
          return commitAiChanges(changes, 'ai');
        },
      },
    }),
  });
  /**
   * With 「AI 修改後自動提交」 on, commits the notes an answer changed.
   *
   * @param {{ pageId: string, title?: string }[]} changes
   * @param {string} verb
   */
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
  const finance = createFinanceApi(path.dirname(BLOG_DIR), store, workspaces, {
    // Only the finance model (local, 設定 → AI), never the notes endpoint.
    generate: (request, signal) =>
      ai.generate({ ...request, use: 'finance' }, signal),
    limits: async () => {
      const settings = await ai.settings();
      return {
        attempts: settings.financeAttempts,
        delay: settings.financeRetryMinutes * 60_000,
      };
    },
    save: (payload) => savePost(payload),
  });
  setTimeout(() => void finance.resumeInbox(), 3000).unref?.();
  const publications = createPublicationStore(publicationsRoot, {
    notesRoot: BLOG_DIR,
  });
  // Only a server on the repository's own workspace and publications may
  // deploy; test and verification servers use temporary directories.
  const repoRoot = path.resolve(
    fileURLToPath(new URL('../..', import.meta.url))
  );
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
   *
   * @type {RouteServices['commitPublication']}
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
   *
   * @param {{ path: string }[]} notes
   * @param {string} message
   * @param {{ publications?: boolean, failure: string }} options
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
        message: `${failure}：${/** @type {{ message?: unknown } | null | undefined} */ (cause)?.message ?? cause}`,
      };
    }
  }
  /** The Taipei day of the last ledger backup (memory only). */
  let backedUp = '';
  /**
   * Once a day, commits the ledger and receipts (finance/ledger.json,
   * manifest.json, receipts/) to the private workspace repository, so each
   * day's books can be recovered. Never pushed anywhere.
   *
   * @param {Date} [now]
   */
  async function backupLedger(now = new Date()) {
    const day = new Date(now.getTime() + 8 * 3600 * 1000)
      .toISOString()
      .slice(0, 10);
    if (backedUp === day) return;
    const workspaceRoot = path.dirname(BLOG_DIR);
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
            'finance/ledger.json',
            'finance/manifest.json',
            'finance/receipts',
            // The ledger once it lives in each workspace (finance:split).
            'pages/*/.finance/*',
          ],
          { cwd: workspaceRoot, maxBuffer: 16 * 1024 * 1024 }
        )
      ).stdout;
    } catch {
      finance.noteBackup({
        at: now.toISOString(),
        state: 'unavailable',
        message: '工作區不是 Git repository，帳本未備份。',
      });
      backedUp = day;
      return;
    }
    const paths = raw
      .split('\0')
      .filter(Boolean)
      .map((entry) => entry.slice(3))
      .filter((value) => !/(^|\/)\.[^/]*\.tmp$/.test(value));
    backedUp = day;
    if (!paths.length) {
      finance.noteBackup({
        at: now.toISOString(),
        state: 'unchanged',
        message: '帳本沒有變更，不需備份。',
      });
      return;
    }
    try {
      const plan = await git.prepareCommit(paths);
      const result = await git.applyCommit({
        id: plan.id,
        token: plan.token,
        message: `finance: 每日帳本備份 ${day}`,
      });
      finance.noteBackup({
        at: now.toISOString(),
        state: 'committed',
        message: `已提交 ${paths.length} 個檔案（${String(result.commit ?? '').slice(0, 8)}）`,
      });
    } catch (cause) {
      // Tried again tomorrow; the files stay as they are.
      finance.noteBackup({
        at: now.toISOString(),
        state: 'failed',
        message: `帳本備份失敗：${/** @type {{ message?: unknown } | null | undefined} */ (cause)?.message ?? cause}`,
      });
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
  /**
   * @param {Parameters<typeof trackedTrashOperations.purge>[0]} target
   * @param {string} [workspaceId]
   * @returns {ReturnType<typeof trackedTrashOperations.purge>}
   */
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
        status: /** @type {{ status?: number }} */ (error).status ?? 500,
        purgedIds: [],
        retryTargets: [target],
      };
    }
  };
  const trashOperations = {
    ...trackedTrashOperations,
    move: async (
      /** @type {Parameters<typeof trackedTrashOperations.move>[0]} */ target
    ) => {
      await trashReview.guard('move', target);
      return trackedTrashOperations.move(target);
    },
    purge: reviewedPurge,
    empty: (
      /** @type {Parameters<typeof rawTrashOperations.empty>[0]} */ payload
    ) => rawTrashOperations.empty(payload, reviewedPurge),
  };
  /** @type {RouteServices['sendTrashResult']} */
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
  /** @type {RouteServices['detail']} */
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
  /** @param {unknown} value */
  const readPost = async (value) => detail(await store.read(value));
  // Parsed page links by page id and revision; rebuilt lazily after edits.
  const backlinkCache = new Map();
  const linkRenames = createLinkRenameOperations({
    directory: path.join(path.dirname(BLOG_DIR), 'operations', 'link-renames'),
    store,
    checkpoint,
  });
  /** @param {any} payload parsed request body, checked by the store */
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

  /**
   * The folder an attachment goes to and the link prefix the note uses.
   *
   * @param {any} payload parsed request body
   */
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

  /**
   * An attachment for a named note goes only beside a note that exists, in
   * either layout; the note's stored path replaces the requested one.
   *
   * @param {any} payload parsed request body
   * @returns {Promise<any>}
   */
  async function withAttachmentNote(payload) {
    if (!payload.postPath) return payload;
    try {
      return {
        ...payload,
        postPath: (await store.read(payload.postPath)).path,
      };
    } catch (error) {
      if (error instanceof ContentError && error.status === 404)
        throw new ContentError('找不到附件所屬的筆記，未寫入附件。', 404);
      throw error;
    }
  }

  /** @param {any} payload parsed request body */
  async function uploadImage(payload) {
    payload = await withAttachmentNote(payload);
    let fileNameInput = String(payload.fileName ?? '');
    const file = {
      name: fileNameInput,
      type: typeof payload.mimeType === 'string' ? payload.mimeType : '',
    };
    let mimeType = imageFileMime(file);
    const heif = isHeifImage(file);
    // A null type is not in the map, so it is refused here.
    if (!heif && !SUPPORTED_IMAGE_TYPES.has(/** @type {string} */ (mimeType))) {
      throw new ContentError(
        '只能上傳 PNG、JPEG、GIF、WebP、AVIF、SVG 或 HEIC／HEIF 圖片。',
        400
      );
    }

    const base64 = typeof payload.data === 'string' ? payload.data : '';
    /** @type {Buffer} */
    let buffer = Buffer.from(base64, 'base64');
    if (buffer.byteLength === 0) {
      throw new ContentError('缺少圖片內容。', 400);
    }
    if (buffer.byteLength > MAX_UPLOAD_BYTES) {
      throw new ContentError('圖片超過 12 MB 上限。', 413);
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
    // A supported type by now (checked above, or JPEG after converting).
    const fallbackExt = /** @type {string} */ (
      SUPPORTED_IMAGE_TYPES.get(/** @type {string} */ (mimeType))
    );
    if (
      !SUPPORTED_IMAGE_EXTENSIONS.has(path.extname(fileNameInput).toLowerCase())
    )
      fileNameInput = `${path.parse(fileNameInput).name || 'image'}${fallbackExt}`;

    const { assetDir, markdownPrefix } = getAssetLocation(payload);
    if (!assetDir.startsWith(`${BLOG_DIR}${path.sep}`)) {
      throw new ContentError('上傳路徑超出筆記資料夾。', 400);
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

  /**
   * Any attachment, sent as the raw request body, into the page's folder.
   *
   * @param {IncomingMessage} req
   * @param {any} payload the query fields
   */
  async function uploadFile(req, payload) {
    const extension = path.extname(String(payload.name ?? '')).toLowerCase();
    if (!ATTACHMENT_EXTENSIONS.has(extension))
      throw new ContentError(
        `不支援的檔案類型${extension ? `（${extension}）` : ''}`,
        415
      );
    const video = TRANSCODE_EXTENSIONS.has(extension);
    const limit = video ? MAX_VIDEO_BYTES : MAX_FILE_BYTES;
    /** @type {Buffer[]} */
    const chunks = [];
    let size = 0;
    // Videos go to a temporary file for ffmpeg instead of staying in memory.
    const temp = video
      ? await mkdtemp(path.join(os.tmpdir(), 'notes-upload-'))
      : undefined;
    const tempFile = temp && path.join(temp, `in${extension}`);
    let body;
    try {
      const out = tempFile ? createWriteStream(tempFile) : undefined;
      try {
        for await (const chunk of req) {
          size += chunk.length;
          if (size > limit)
            throw new ContentError(
              `檔案超過 ${limit / 1024 / 1024} MB 上限`,
              413
            );
          if (out) {
            if (!out.write(chunk)) await once(out, 'drain');
          } else chunks.push(chunk);
        }
      } finally {
        if (out) await new Promise((done) => out.end(done));
      }
      if (!size) throw new ContentError('檔案是空的', 400);
      const converted = tempFile && (await transcodeVideo(tempFile, extension));
      body = converted
        ? { bytes: converted, extension: '.mp4' }
        : {
            bytes: tempFile ? await readFile(tempFile) : Buffer.concat(chunks),
            extension,
          };
    } finally {
      if (temp) await rm(temp, { recursive: true, force: true });
    }
    const { bytes, extension: stored } = body;
    return withSource(async () => {
      payload = await withAttachmentNote(payload);
      const { assetDir, markdownPrefix } = getAssetLocation(payload);
      if (!assetDir.startsWith(`${BLOG_DIR}${path.sep}`))
        throw new ContentError('上傳路徑超出筆記資料夾。', 400);
      const fileName = await writeAttachment(
        BLOG_DIR,
        assetDir,
        sanitizeAssetFileName(
          String(payload.name).replace(/\.[^.]+$/, stored),
          stored,
          'file'
        ),
        bytes
      );
      const fullPath = path.join(assetDir, fileName);
      return {
        fileName,
        name: String(payload.name),
        size: bytes.length,
        kind: attachmentKind(stored),
        url: `${markdownPrefix}${fileName}`,
        path: path.relative(BLOG_DIR, fullPath).split(path.sep).join('/'),
      };
    });
  }

  // Route tables, dispatched from `handle` where their `if` blocks used to be.
  const indexRoutes = createIndexRoutes({
    workspaces,
    pageIndex,
    store,
    savePost,
    getRequestBody,
    sendJson,
  });
  const aiRoutes = createAiRoutes({
    ai,
    agent,
    store,
    workspaces,
    twitter,
    diagramTools,
    diagramStore,
    repoCache,
    placeDiagram,
    regeneratePayload,
    withSource,
    getRequestBody,
    sendJson,
  });
  const chatRoutes = createChatRoutes({
    chats,
    workspaces,
    ai,
    agent,
    store,
    history,
    checkpoint,
    aiCheckpoint,
    trashOperations,
    reliableSave,
    commitAiChanges,
    placeDiagram,
    savePost,
    withSource,
    getRequestBody,
    sendJson,
  });
  const gitRoutes = createGitRoutes({
    git,
    gitRestore,
    withSource,
    detail,
    getRequestBody,
    sendJson,
  });
  const databaseRoutes = createDatabaseRoutes({
    databases,
    workspaces,
    getRequestBody,
    sendJson,
  });
  const cardRoutes = createCardRoutes({
    bookmarks,
    github,
    cardCache,
    getRequestBody,
    sendJson,
  });
  const leetcodeRoutes = createLeetcodeRoutes({
    leetcode,
    leetcodeImporter,
    withSource,
    detail,
    getRequestBody,
    sendJson,
  });
  const dailyRoutes = createDailyRoutes({
    ai,
    workspaces,
    inbox,
    daily,
    detail,
    getRequestBody,
    sendJson,
    BLOG_DIR,
  });
  const companionRoutes = createCompanionRoutes({
    ai,
    BLOG_DIR,
    // Every diary workspace's yesterday and today, for companions allowed to read it.
    diary: async (today) =>
      (
        await Promise.all(
          (
            await workspaces.list()
          )
            .filter((workspace) => workspace.features?.includes('diary'))
            .map((workspace) => daily.digest(workspace.id, today))
        )
      )
        .filter(Boolean)
        .join('\n'),
    getRequestBody,
    sendJson,
  });
  const financeRoutes = createFinanceRoutes({
    finance,
    withSource,
    getRequestBody,
    sendJson,
  });
  const workspaceRoutes = createWorkspaceRoutes({
    workspaces,
    blueprints,
    store,
    databases,
    BLOG_DIR,
    parseZipUpload,
    detail,
    withSource,
    getRequestBody,
    sendJson,
  });
  const linkRoutes = createLinkRoutes({
    store,
    history,
    checkpoint,
    linkRenames,
    pageIndex,
    backlinkCache,
    savePost,
    detail,
    getRequestBody,
    sendJson,
  });
  const publicationPreviewRoutes = createPublicationPreviewRoutes({
    store,
    publications,
    getRequestBody,
    sendJson,
  });
  const publicationRoutes = createPublicationRoutes({
    store,
    workspaces,
    publications,
    finance,
    deployer,
    autoCommit,
    commitPublication,
    renderPreview,
    BLOG_DIR,
    publicationsRoot,
    detail,
    withSource,
    getRequestBody,
    sendJson,
    sendHtml,
  });
  const publicationCheckRoutes = createPublicationCheckRoutes({
    store,
    publications,
    sendJson,
  });
  const streamRoutes = createStreamRoutes({
    store,
    presence,
    watcher,
    deltas,
    streams,
    eventStreams,
    getRequestBody,
    sendJson,
  });
  const pageReadRoutes = createPageReadRoutes({
    workspaces,
    store,
    BLOG_DIR,
    walkPosts,
    readPost,
    sendJson,
  });
  const pageWriteRoutes = createPageWriteRoutes({
    workspaces,
    linkRenames,
    reliableSave,
    savePost,
    detail,
    getRequestBody,
    sendJson,
    agentToken: agentApiToken,
    store,
    aiCheckpoint,
    withSource,
  });
  const assetRoutes = createAssetRoutes({
    BLOG_DIR,
    serveRoot,
    htmlProvider,
    sendHtml,
  });
  const trashRoutes = createTrashRoutes({
    workspaces,
    trashReview,
    trashOperations,
    sendTrashResult,
    withSource,
    detail,
    getRequestBody,
    sendJson,
  });
  const moveRoutes = createMoveRoutes({ store, getRequestBody, sendJson });
  // Scheduled copies of the whole workspace (Settings → 備份); notes-server
  // starts the schedule, other hosts of this API only answer the routes.
  const backups = createBackupService({
    workspace: path.dirname(BLOG_DIR),
    publications: publicationsRoot,
    onError: (message) =>
      errorLog.add({
        source: 'server',
        status: 500,
        method: 'BACKUP',
        path: '/api/cms/backup',
        message,
      }),
  });
  // 日記's nightly summary; notes-server starts it, like the backups.
  const diaryNight = createDiaryNight({
    ai,
    daily,
    workspaces,
    onError: (message, pagePath) =>
      errorLog.add({
        source: 'server',
        status: 500,
        method: 'DIARY',
        path: `/api/cms/daily/summarize ${pagePath}`,
        message,
      }),
  });
  const backupRoutes = createBackupRoutes({
    backups,
    getRequestBody,
    sendJson,
  });
  // Temporary iOS IME diagnostics (src/components/cms/key-trace.ts): the
  // opted-in client's key events go to this server's log.
  const keyTraceRoutes = [
    {
      method: 'GET',
      path: '/api/cms/error-log',
      /** @param {{ res: import('node:http').ServerResponse }} context */
      handler: async ({ res }) => {
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, { entries: errorLog.list() });
      },
    },
    {
      method: 'DELETE',
      path: '/api/cms/error-log',
      /** @param {{ res: import('node:http').ServerResponse }} context */
      handler: async ({ res }) => {
        errorLog.clear();
        sendJson(res, 200, { entries: [] });
      },
    },
    {
      // Errors in the app itself (also on iPhone, where there is no console).
      method: 'POST',
      path: '/api/cms/error-log',
      /** @param {{ req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse }} context */
      handler: async ({ req, res }) => {
        const body = parseJsonObject(
          String(await getRequestBody(req)).slice(0, 20_000),
          { empty: '{}' }
        );
        errorLog.add({
          source: 'client',
          message: body.message,
          stack: body.stack,
          page: body.page,
          agent: req.headers['user-agent'],
        });
        sendJson(res, 200, { ok: true });
      },
    },
    {
      method: 'POST',
      path: '/api/cms/key-trace',
      /** @param {{ req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse }} context */
      handler: async ({ req, res }) => {
        const body = String(await getRequestBody(req)).slice(0, 200_000);
        console.log(`[key-trace] ${body}`);
        sendJson(res, 200, { ok: true });
      },
    },
  ];
  const uploadRoutes = createUploadRoutes({
    store,
    BLOG_DIR,
    uploadFile,
    uploadImage,
    withSource,
    getRequestBody,
    sendJson,
  });

  /**
   * @param {IncomingMessage} req
   * @param {ServerResponse} res
   * @param {() => void} next
   */
  const handle = async (req, res, next) => {
    if (!req.url) {
      next();
      return;
    }

    const url = new URL(req.url, 'http://localhost');
    /** @type {Record<string, string>} */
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

    // SRV01: read-only; commit ids and subjects, no paths or diffs.
    if (url.pathname === '/api/cms/server-version' && req.method === 'GET') {
      sendJson(
        res,
        200,
        serverVersion?.() ?? {
          commit: null,
          complete: false,
          reason: '這個伺服器沒有記錄版本。',
          changes: [],
        }
      );
      return;
    }
    try {
      if (await dispatchRoutes(keyTraceRoutes, { req, res, url })) return;
      if (await dispatchRoutes(financeRoutes, { req, res, url })) return;
      if (await dispatchRoutes(publicationPreviewRoutes, { req, res, url }))
        return;
      if (await dispatchRoutes(aiRoutes, { req, res, url })) return;
      if (await dispatchRoutes(workspaceRoutes, { req, res, url })) return;
      if (await dispatchRoutes(linkRoutes, { req, res, url })) return;
      if (await dispatchRoutes(publicationRoutes, { req, res, url })) return;
      if (await dispatchRoutes(assetRoutes, { req, res, url })) return;

      if (await dispatchRoutes(publicationCheckRoutes, { req, res, url }))
        return;

      if (await dispatchRoutes(streamRoutes, { req, res, url })) return;
      if (await dispatchRoutes(databaseRoutes, { req, res, url })) return;
      if (await dispatchRoutes(cardRoutes, { req, res, url })) return;
      if (await dispatchRoutes(leetcodeRoutes, { req, res, url })) return;
      if (await dispatchRoutes(dailyRoutes, { req, res, url })) return;
      if (await dispatchRoutes(companionRoutes, { req, res, url })) return;
      if (await dispatchRoutes(indexRoutes, { req, res, url })) return;
      if (await dispatchRoutes(chatRoutes, { req, res, url })) return;

      if (await dispatchRoutes(pageReadRoutes, { req, res, url })) return;

      if (await dispatchRoutes(gitRoutes, { req, res, url })) return;
      if (await dispatchRoutes(pageWriteRoutes, { req, res, url })) return;

      if (await dispatchRoutes(trashRoutes, { req, res, url })) return;

      if (await dispatchRoutes(backupRoutes, { req, res, url })) return;

      if (await dispatchRoutes(moveRoutes, { req, res, url })) return;

      if (await dispatchRoutes(uploadRoutes, { req, res, url })) return;

      if (url.pathname.startsWith('/api/cms/')) {
        sendNotFound(res);
        return;
      }
    } catch (error) {
      const { status, body } = errorResponse(error);
      // Routine answers (login, missing page, save conflict) are not failures.
      if (![401, 403, 404, 409].includes(status)) {
        errorLog.add({
          source: 'server',
          status,
          method: req.method,
          path: url.pathname,
          message: body.error,
          stack: status >= 500 ? /** @type {any} */ (error)?.stack : undefined,
        });
        if (status >= 500) console.error(error);
      }
      sendJson(res, status, body);
      return;
    }

    next();
  };
  return {
    handle,
    store,
    publications,
    workspaces,
    backups,
    diaryNight,
    finance: {
      autoSync: async (
        /** @type {Parameters<typeof finance.autoSync>[0]} */ options = {}
      ) => {
        const result = await withSource(() => finance.autoSync(options));
        await backupLedger(options?.now);
        return result;
      },
    },
    closeEvents,
    close: () => {
      closeEvents();
      backups.stop();
      return finance.close();
    },
    html: getCmsHtml,
  };
}
