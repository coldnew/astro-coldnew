/**
 * Services `createWorkspaceApi` hands to the route tables in `scripts/api`.
 * Each `create<Domain>Routes` takes `Pick<RouteServices, ...>` of the names
 * it uses. Service objects are typed from their factories' inferred return
 * types; the helpers defined inside `workspace-api.mjs` are spelled out here.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { createAiService } from '../ai/ai-service.mjs';
import type { createBlogDeployer } from '../publish/blog-deploy.mjs';
import type { createBookmarkService } from '../integrations/bookmark-service.mjs';
import type { createCardCache } from '../content/card-cache.mjs';
import type { createChatAgent } from '../ai/chat-agent.mjs';
import type { createChatStore } from '../ai/chat-store.mjs';
import type { createDailyNotes } from '../content/daily-notes.mjs';
import type { createDatabases } from '../content/databases.mjs';
import type { createDiagramStore } from '../content/diagram-store.mjs';
import type { createDiagramTools } from '../content/diagram-tools.mjs';
import type { createGitNoteRestore } from '../content/git-note-restore.mjs';
import type { createGitHubService } from '../integrations/github-service.mjs';
import type { createInbox } from '../content/inbox.mjs';
import type { createLeetCodeImporter } from '../integrations/leetcode-importer.mjs';
import type { createLeetCodeService } from '../integrations/leetcode-service.mjs';
import type { createLinkRenameOperations } from '../content/link-rename-operations.mjs';
import type { createNoteDeltas } from '../content/note-deltas.mjs';
import type { createNoteHistory } from '../content/note-history.mjs';
import type { BacklinkCache } from '../content/page-backlinks.mjs';
import type { createPageIndex } from '../content/page-index.mjs';
import type { createPublicationStore } from '../publish/publication-store.mjs';
import type { createReliableNoteSave } from '../content/reliable-note-save.mjs';
import type { createRepoCache } from '../repo-access.mjs';
import type { createTrashRecovery } from '../content/trash-recovery.mjs';
import type { createTrashReview } from '../content/trash-review.mjs';
import type { createTwitterService } from '../integrations/twitter-service.mjs';
import type { createBlueprintService } from '../workspace/workspace-blueprints.mjs';
import type { createWorkspaceGit } from '../workspace/workspace-git.mjs';
import type { createWorkspacePresence } from '../workspace/workspace-presence.mjs';
import type { createWorkspaceRegistry } from '../workspace/workspace-registry.mjs';
import type { createWorkspaceWatcher } from '../workspace/workspace-watcher.mjs';

import type {
  ContentStore,
  PageSummary,
  StoredPage,
} from '../content/note-types';

export type { StoredPage };

/** A page with the preview URL `detail` adds for the client. */
export type DetailedPage<T> = T & { previewUrl: string };

/** One open event stream (SSE) a tab holds. */
export type EventStream = {
  res: ServerResponse;
  /** The page whose presence list this stream carries. */
  pageId: string | null;
  unsubscribe: (() => void) | undefined;
};

/** Result of a trash operation, sent by `sendTrashResult`. */
export type TrashResult = { ok: boolean; [key: string]: unknown };

/**
 * A finance service bag. Kept loose on purpose: `finance-*` modules are
 * outside the type check while they are being split.
 */
export type FinanceService = {
  [name: string]: (...args: any[]) => any;
};

export type RouteServices = {
  // Request and response helpers.
  getRequestBody: (req: IncomingMessage) => Promise<string>;
  sendJson: (res: ServerResponse, status: number, payload: unknown) => void;
  sendHtml: (res: ServerResponse, status: number, html: string) => void;
  sendTrashResult: (res: ServerResponse, result: TrashResult) => void;
  /** Runs an operation while the workspace source may not be swapped. */
  withSource: <T>(operation: () => T | Promise<T>) => Promise<Awaited<T>>;
  detail: <T extends { id: string }>(post: T) => DetailedPage<T>;

  // Paths and options.
  BLOG_DIR: string;
  publicationsRoot: string;
  serveRoot: boolean;
  autoCommit: boolean;
  htmlProvider?: () => Promise<string>;
  renderPreview?: (...args: any[]) => Promise<string>;

  // Services.
  ai: ReturnType<typeof createAiService>;
  agent: ReturnType<typeof createChatAgent>;
  store: ContentStore;
  twitter: ReturnType<typeof createTwitterService>;
  /** Local archify tools, or the agent worker's (only `archify()` here). */
  diagramTools: Pick<ReturnType<typeof createDiagramTools>, 'archify'>;
  diagramStore: ReturnType<typeof createDiagramStore>;
  repoCache: Pick<ReturnType<typeof createRepoCache>, 'info' | 'clear'>;
  chats: ReturnType<typeof createChatStore>;
  workspaces: ReturnType<typeof createWorkspaceRegistry>;
  history: ReturnType<typeof createNoteHistory>;
  reliableSave: ReturnType<typeof createReliableNoteSave>;
  git: ReturnType<typeof createWorkspaceGit>;
  gitRestore: ReturnType<typeof createGitNoteRestore>;
  databases: ReturnType<typeof createDatabases>;
  bookmarks: ReturnType<typeof createBookmarkService>;
  github: ReturnType<typeof createGitHubService>;
  cardCache: ReturnType<typeof createCardCache>;
  leetcode: ReturnType<typeof createLeetCodeService>;
  leetcodeImporter: ReturnType<typeof createLeetCodeImporter>;
  inbox: ReturnType<typeof createInbox>;
  daily: ReturnType<typeof createDailyNotes>;
  finance: FinanceService;
  blueprints: ReturnType<typeof createBlueprintService>;
  linkRenames: ReturnType<typeof createLinkRenameOperations>;
  pageIndex: ReturnType<typeof createPageIndex>;
  publications: ReturnType<typeof createPublicationStore>;
  deployer: ReturnType<typeof createBlogDeployer> | null;
  presence: ReturnType<typeof createWorkspacePresence>;
  watcher: ReturnType<typeof createWorkspaceWatcher>;
  deltas: ReturnType<typeof createNoteDeltas>;
  trashReview: ReturnType<typeof createTrashReview>;
  /** The tracked trash operations with the review guards in front. */
  trashOperations: ReturnType<typeof createTrashRecovery>;

  // State shared with `workspace-api.mjs`.
  streams: Set<ServerResponse>;
  eventStreams: Map<string, EventStream>;
  /** Parsed page links by page id and revision. */
  backlinkCache: BacklinkCache;

  // Operations defined inside `workspace-api.mjs`.
  savePost: (payload: any) => Promise<any>;
  checkpoint: (
    page: StoredPage,
    options?: { force?: boolean }
  ) => Promise<unknown>;
  aiCheckpoint: (page: StoredPage) => Promise<unknown>;
  commitAiChanges: (
    changes: { pageId: string; title?: string }[],
    verb: string
  ) => Promise<unknown>;
  commitPublication: (
    page: StoredPage | null,
    verb: string,
    title?: string
  ) => Promise<unknown>;
  placeDiagram: (
    id: unknown,
    postPath: unknown
  ) => Promise<{
    page: StoredPage;
    props: Record<string, string>;
    mdx: string;
  }>;
  regeneratePayload: (request: unknown) => Promise<Record<string, unknown>>;
  parseZipUpload: (req: IncomingMessage) => Promise<{
    zipBuffer: Buffer;
    /** The `options` object of a JSON upload, as sent. */
    options: Record<string, any>;
  }>;
  walkPosts: () => Promise<
    (DetailedPage<PageSummary> & { published: boolean })[]
  >;
  readPost: (value: unknown) => Promise<DetailedPage<StoredPage>>;
  uploadImage: (payload: any) => Promise<Record<string, unknown>>;
  uploadFile: (
    req: IncomingMessage,
    payload: any
  ) => Promise<Record<string, unknown>>;
};

/** What the routes read from a thrown value before sending it on. */
export type ErrorWithCode = { code?: unknown; status?: number };
