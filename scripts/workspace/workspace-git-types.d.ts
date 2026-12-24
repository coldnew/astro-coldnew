/**
 * Shapes shared by the workspace Git modules (`workspace-git*.mjs`): the
 * repository context, the bounded git runner and the remote operation
 * records kept under `.git/notes-remote-operations`.
 */
import type { ContentError } from '../content/content-errors.mjs';

/** The repository and the source roots a workspace exposes to Git views. */
export type GitContext = {
  root: string;
  roots: { space: string; directory: string }[];
  publicationIncluded: boolean;
};

/** A context plus the git directory and the remote operation records folder. */
export type GitSession = GitContext & { gitDir: string; base: string };

export type GitCommandOptions = {
  maxOutputBytes?: number;
  env?: Record<string, string>;
  timeoutMs?: number;
  /** Resolve with the raw bytes instead of text. */
  bytes?: boolean;
  /** Refuse output that is not valid UTF-8. */
  utf8Fatal?: boolean;
  input?: string | Buffer;
};

/**
 * Runs git in `cwd`. With `allowMissing`, exit code 1 without stderr
 * resolves to null instead of failing; `bytes: true` resolves to a Buffer.
 */
export type GitCommand = {
  (
    cwd: string,
    args: string[],
    allowMissing: boolean,
    options: GitCommandOptions & { bytes: true }
  ): Promise<Buffer>;
  (
    cwd: string,
    args: string[],
    allowMissing: true,
    options?: GitCommandOptions
  ): Promise<string | null>;
  (
    cwd: string,
    args: string[],
    allowMissing?: false,
    options?: GitCommandOptions
  ): Promise<string>;
};

/** Builds the 409 error remote operations answer with. */
export type GitFail = (message: string, code?: string) => ContentError;

/**
 * A prepared remote operation. Written by `prepareRemote` and read back from
 * JSON; `read` validates the fields it relies on, the rest are captured
 * snapshot values compared as JSON.
 */
export type RemotePlan = {
  version: number;
  id: string;
  root: string;
  operation: 'fetch' | 'push' | 'pull' | 'create-branch';
  /** The branch the plan was captured on. */
  ref?: string;
  /** The reviewed fast-forward of a pull plan. */
  pull?: any;
  [field: string]: any;
};

/** A remote operation record file. */
export type RemoteRecord = {
  plan: RemotePlan;
  token: string;
  state: string;
  message?: string;
  result?: { commit: string; trackingApplied: boolean; [field: string]: any };
  workerGroup?: number | null;
  [field: string]: any;
};

/** The client view of a record: the plan with its token, state and outcome. */
export type RemoteView = RemotePlan & {
  token: string;
  state: string;
  message?: string;
  result?: RemoteRecord['result'];
};

/** What `createWorkspaceGitRemotePlans` hands the fetch and push modules. */
export type RemoteOperationServices = {
  session: () => Promise<GitSession>;
  directory: (ctx: GitSession) => Promise<void>;
  read: (ctx: GitSession, id: unknown, token: unknown) => Promise<RemoteRecord>;
  write: (ctx: GitSession, record: RemoteRecord) => Promise<void>;
  view: (record: RemoteRecord) => RemoteView;
  locked: <T>(
    ctx: GitSession,
    operation: () => T | Promise<T>
  ) => Promise<Awaited<T>>;
  checkRemotePlan: (input: { id: unknown; token: unknown }) => Promise<unknown>;
  command: GitCommand;
  transport: (ctx: GitSession, plan: RemotePlan) => Promise<string>;
  allRecords: (ctx: GitSession) => Promise<RemoteRecord[]>;
  fail: GitFail;
  workerGroup?: number;
};

/** A confirmation body: the record id and the token the preview showed. */
export type RemoteConfirmation = { id: unknown; token: unknown };

/**
 * gray-matter exposes its parsers as `matter.engines` at runtime, which its
 * type declarations leave out. Git views call the YAML parser directly so
 * no other frontmatter language runs.
 */
export type MatterWithEngines = typeof import('gray-matter') & {
  engines: { yaml: { parse(text: string): any } };
};
