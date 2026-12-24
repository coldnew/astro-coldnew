// @ts-check
/** @import { GitCommandOptions, GitContext, MatterWithEngines } from './workspace-git-types' */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';
import { ContentError } from '../content/content-errors.mjs';
import { runGitCommitWorker } from '../content/git-commit-worker.mjs';
import { isWorkspaceSourcePath } from './workspace-backup.mjs';
import { createWorkspaceGitCommits } from './workspace-git-commits.mjs';
import { createWorkspaceGitRemoteStatus } from './workspace-git-remote.mjs';
import { createWorkspaceGitRemotePlans } from './workspace-git-remote-plans.mjs';
import { withWorkspaceSource } from './workspace-transition.mjs';

const LIMIT = 512 * 1024;
const within = (/** @type {string} */ root, /** @type {string} */ file) =>
  file === root || file.startsWith(`${root}${path.sep}`);
const slash = (/** @type {string} */ value) => value.split(path.sep).join('/');
/** @param {string} message */
function problem(message) {
  const error = new ContentError(message, 409);
  error.code = 'WORKSPACE_GIT_UNAVAILABLE';
  return error;
}
/**
 * Bounded argv runner. Read APIs stay read-only; planned mutations are isolated below.
 *
 * @param {{
 *   workspace: string,
 *   publications: string,
 *   commitHooks?: Partial<Pick<Parameters<typeof createWorkspaceGitCommits>[0], 'afterRef' | 'beforeRef'>>,
 *   remoteHooks?: Partial<Pick<Parameters<typeof createWorkspaceGitRemotePlans>[0], 'beforeFetch' | 'afterFetch' | 'beforePush' | 'afterPush'>>,
 *   workerGroup?: number,
 *   gitTimeoutMs?: number,
 * }} options
 */
export function createWorkspaceGit({
  workspace,
  publications,
  commitHooks = {},
  remoteHooks = {},
  workerGroup,
  gitTimeoutMs = 10000,
}) {
  /**
   * @param {string} cwd
   * @param {string[]} args
   * @param {boolean} [allowMissing]
   * @param {GitCommandOptions} [options]
   * @returns {Promise<any>} text, bytes with `options.bytes`, or null when
   *   `allowMissing` accepts exit code 1 (see `GitCommand`)
   */
  async function command(cwd, args, allowMissing = false, options = {}) {
    const outputLimit = options.maxOutputBytes ?? LIMIT;
    if (
      !Number.isSafeInteger(outputLimit) ||
      outputLimit < 1 ||
      outputLimit > 16 * 1024 * 1024
    )
      throw problem('Git 讀取大小上限無效。');
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))
    );
    try {
      const stdout = await new Promise((resolve, reject) => {
        const child = spawn(
          'rtk',
          [
            'proxy',
            'git',
            '--no-pager',
            '--literal-pathspecs',
            '-c',
            'core.fsmonitor=false',
            ...args,
          ],
          {
            cwd,
            env: {
              ...env,
              GIT_OPTIONAL_LOCKS: '0',
              GIT_TERMINAL_PROMPT: '0',
              ...options.env,
            },
            detached: !workerGroup,
            stdio: ['pipe', 'pipe', 'pipe'],
          }
        );
        /** @type {Buffer[]} */
        const output = [],
          /** @type {Buffer[]} */
          errors = [];
        let outputSize = 0,
          errorSize = 0,
          /** @type {(Error & { killed?: boolean }) | undefined} */
          failure;
        const stop = (/** @type {string} */ message) => {
          failure = Object.assign(new Error(message), { killed: true });
          try {
            if (workerGroup || child.pid)
              // The condition above saw one of the two set.
              process.kill(
                -(/** @type {number} */ (workerGroup ?? child.pid)),
                'SIGKILL'
              );
          } catch {}
        };
        const timer = setTimeout(
          () => stop('Git command timed out'),
          options.timeoutMs ?? gitTimeoutMs
        );
        child.stdout.on('data', (chunk) => {
          outputSize += chunk.length;
          if (outputSize > outputLimit) stop('Git output limit');
          else output.push(chunk);
        });
        child.stderr.on('data', (chunk) => {
          errorSize += chunk.length;
          if (errorSize > LIMIT) stop('Git output limit');
          else errors.push(chunk);
        });
        child.once('error', (error) => {
          failure = error;
        });
        child.once('close', (code) => {
          clearTimeout(timer);
          if (failure || code !== 0)
            reject(
              Object.assign(failure ?? new Error('Git command failed'), {
                code,
                stderr: Buffer.concat(errors).toString('utf8'),
              })
            );
          else {
            try {
              const bytes = Buffer.concat(output);
              resolve(
                options.bytes
                  ? bytes
                  : options.utf8Fatal
                    ? new TextDecoder('utf-8', { fatal: true }).decode(bytes)
                    : bytes.toString('utf8')
              );
            } catch (error) {
              reject(error);
            }
          }
        });
        child.stdin.on('error', () => {});
        child.stdin.end(options.input ?? '');
      });
      return stdout;
    } catch (cause) {
      /** @typedef {{ code?: unknown, stderr?: string, killed?: boolean }} GitFailure */
      if (
        allowMissing &&
        /** @type {GitFailure} */ (cause).code === 1 &&
        !(/** @type {GitFailure} */ (cause).stderr?.trim())
      )
        return null;
      // Do not expose config, remote URLs or arbitrary command stderr to the UI.
      throw problem(
        /** @type {GitFailure} */ (cause).killed ||
          /** @type {GitFailure} */ (cause).code ===
            'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'
          ? 'Git 讀取超過時間或大小上限，請縮小範圍後重新讀取。'
          : '無法讀取 Git 資料，請確認 Git 可用、工作區屬於可信任的 repository，再重新讀取。'
      );
    }
  }
  /** @returns {Promise<GitContext>} */
  async function context() {
    let local;
    try {
      local = await realpath(workspace);
    } catch {
      throw problem('工作區來源目錄不存在，未初始化 Git。');
    }
    let root;
    try {
      root = await realpath(
        (await command(local, ['rev-parse', '--show-toplevel'])).trim()
      );
    } catch {
      throw problem(
        '此工作區尚未位於可讀取的 Git repository，未初始化或修改任何檔案。'
      );
    }
    const roots = [{ space: 'workspace', directory: local }];
    let publicationIncluded = false;
    try {
      const directory = await realpath(publications);
      const publicationRepo = await realpath(
        (await command(directory, ['rev-parse', '--show-toplevel'])).trim()
      );
      if (publicationRepo === root && within(root, directory)) {
        roots.push({ space: 'publications', directory });
        publicationIncluded = true;
      }
    } catch {
      /* Separate or absent publication repository is not silently included. */
    }
    return { root, roots, publicationIncluded };
  }
  /**
   * @param {GitContext} ctx
   * @param {unknown} value
   * @returns {value is string}
   */
  function eligible(ctx, value) {
    if (
      typeof value !== 'string' ||
      !value ||
      value.includes('\\') ||
      value.split('/').some((part) => !part || part === '.' || part === '..') ||
      [...value].some(
        (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127
      )
    )
      return false;
    const file = path.resolve(ctx.root, value);
    return (
      within(ctx.root, file) &&
      ctx.roots.some(
        ({ space, directory }) =>
          within(directory, file) &&
          isWorkspaceSourcePath(space, slash(path.relative(directory, file)))
      )
    );
  }
  /**
   * @param {GitContext} ctx
   * @param {unknown} value
   */
  async function safePath(ctx, value) {
    if (!eligible(ctx, value))
      throw problem('此路徑不在允許的筆記來源範圍內。');
    const file = path.resolve(ctx.root, value);
    // Check each existing component. Never inspect a symlink target, including
    // a source subdirectory redirected outside the configured workspace.
    let current = ctx.root;
    for (const part of value.split('/')) {
      current = path.join(current, part);
      try {
        const info = await lstat(current);
        if (
          info.isSymbolicLink() ||
          (current !== file && !info.isDirectory()) ||
          (current === file && (!info.isFile() || info.nlink !== 1))
        )
          throw problem('Git 檢視只支援一般來源檔案，不讀取連結或特殊檔案。');
      } catch (error) {
        if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
          break;
        throw error;
      }
    }
    return file;
  }
  /** @param {GitContext} ctx */
  async function hasHead(ctx) {
    return (
      (await command(
        ctx.root,
        ['rev-parse', '--verify', '--quiet', 'HEAD'],
        true
      )) !== null
    );
  }
  const remoteStatus = createWorkspaceGitRemoteStatus({ command });
  async function status() {
    const ctx = await context();
    const raw = await command(ctx.root, [
      'status',
      '--porcelain=v1',
      '-z',
      '--untracked-files=all',
      '--',
      ...ctx.roots.map(
        ({ directory }) => slash(path.relative(ctx.root, directory)) || '.'
      ),
    ]);
    const tokens = raw.split('\0'),
      files = [];
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (!token) continue;
      const index = token[0],
        worktree = token[1],
        file = token.slice(3);
      const original =
        index === 'R' || index === 'C' || worktree === 'R' || worktree === 'C'
          ? tokens[++i]
          : undefined;
      if (!eligible(ctx, file)) continue;
      files.push({
        path: file,
        index,
        worktree,
        ...(original && eligible(ctx, original) ? { original } : {}),
      });
    }
    const branch =
      (
        await command(
          ctx.root,
          ['symbolic-ref', '--quiet', '--short', 'HEAD'],
          true
        )
      )?.trim() ?? '';
    return {
      branch,
      hasHead: await hasHead(ctx),
      publicationIncluded: ctx.publicationIncluded,
      files,
      remote: await remoteStatus(ctx),
    };
  }
  /** @param {any} value the requested path (a query value); `safePath` refuses anything but an eligible source path */
  async function diff(value) {
    const ctx = await context();
    const file = await safePath(ctx, value);
    const base = [
      'diff',
      '--no-ext-diff',
      '--no-textconv',
      '--no-color',
      '--src-prefix=a/',
      '--dst-prefix=b/',
    ];
    const staged = await command(ctx.root, [...base, '--cached', '--', value]);
    const working = await command(ctx.root, [...base, '--', value]);
    const tracked = Boolean(
      (await command(ctx.root, ['ls-files', '-z', '--', value])).trim()
    );
    let untracked = null;
    if (!tracked) {
      try {
        const info = await lstat(file);
        if (info.size > LIMIT) throw problem('未追蹤來源超過文字預覽上限。');
        const handle = await open(
          file,
          constants.O_RDONLY | constants.O_NOFOLLOW
        );
        let bytes;
        try {
          const actual = await handle.stat();
          if (
            !actual.isFile() ||
            actual.nlink !== 1 ||
            actual.ino !== info.ino ||
            actual.dev !== info.dev
          )
            throw problem('來源已變更或不是獨立的一般檔案，請重新讀取。');
          const chunks = [];
          let size = 0;
          for await (const chunk of handle.createReadStream({
            autoClose: false,
          })) {
            size += chunk.length;
            if (size > LIMIT) throw problem('未追蹤來源超過文字預覽上限。');
            chunks.push(chunk);
          }
          bytes = Buffer.concat(chunks);
        } finally {
          await handle.close();
        }
        untracked = bytes.includes(0)
          ? '（二進位附件，不顯示內容）'
          : bytes.toString('utf8');
      } catch (error) {
        if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT')
          throw error;
      }
    }
    return { path: value, staged, working, untracked };
  }
  /** @param {any} value the requested path (a query value); `safePath` refuses anything but an eligible source path */
  async function history(value) {
    const ctx = await context();
    await safePath(ctx, value);
    if (!(await hasHead(ctx))) return { path: value, commits: [] };
    const raw = await command(ctx.root, [
      'log',
      '--no-show-signature',
      '--follow',
      '-n',
      '30',
      '-z',
      '--name-only',
      '--format=%H%x00%aI%x00%an%x00%s',
      '--',
      value,
    ]);
    const fields = raw.split('\0');
    const commits = [];
    let notice;
    for (let i = 0; i + 3 < fields.length; ) {
      const [id, date, author, subject] = fields.slice(i, i + 4);
      if (!/^[a-f0-9]{40,64}$/.test(id))
        throw problem('無法辨識 Git 歷史回應。');
      i += 4;
      const names = [];
      while (i < fields.length && !/^[a-f0-9]{40,64}$/.test(fields[i])) {
        const name = fields[i++].replace(/^\n/, '');
        if (name) names.push(name);
      }
      const historicalPath = names.find(
        (name) =>
          eligible(ctx, name) ||
          (name.startsWith('src/content/blog/') &&
            isWorkspaceSourcePath(
              'workspace',
              `pages/${name.slice('src/content/blog/'.length)}`
            ))
      );
      if (!historicalPath) {
        notice =
          '更早的歷史路徑不在允許的筆記來源範圍內，已停止讀取；未顯示不相關檔案內容。';
        break;
      }
      commits.push({ id, date, author, subject, path: historicalPath });
    }
    return { path: value, commits, ...(notice ? { notice } : {}) };
  }
  /**
   * @param {unknown} value
   * @param {unknown} id
   */
  async function commitDiff(value, id) {
    if (typeof id !== 'string' || !/^[a-f0-9]{40,64}$/.test(id))
      throw problem('無效的提交版本。');
    // Only commits proven to belong to this file's bounded history are accepted.
    const record = (await history(value)).commits.find(
      (commit) => commit.id === id
    );
    if (!record) throw problem('此提交不在目前顯示的單篇歷史內，請重新讀取。');
    const ctx = await context();
    return {
      id,
      path: record.path,
      diff: await command(ctx.root, [
        'show',
        '--no-show-signature',
        '--format=',
        '--no-ext-diff',
        '--no-textconv',
        '--no-color',
        id,
        '--',
        record.path,
      ]),
    };
  }
  /**
   * @param {unknown} relativePath
   * @param {unknown} [id]
   */
  async function pagePath(relativePath, id) {
    if (typeof relativePath !== 'string' || !relativePath)
      throw problem('請指定目前筆記的來源路徑。');
    const ctx = await context();
    const pageRoot = path.join(ctx.roots[0].directory, 'pages');
    const file = path.resolve(pageRoot, relativePath);
    if (!within(pageRoot, file)) throw problem('無效的筆記路徑。');
    const value = slash(path.relative(ctx.root, file));
    const safe = await safePath(ctx, value);
    if (id) {
      const handle = await open(
        safe,
        constants.O_RDONLY | constants.O_NOFOLLOW
      );
      try {
        const info = await handle.stat();
        if (!info.isFile() || info.nlink !== 1 || info.size > LIMIT)
          throw problem('筆記來源無法安全核對或超過讀取上限。');
        const bytes = Buffer.alloc(Math.min(LIMIT + 1, info.size + 1));
        const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
        const raw = bytes.subarray(0, bytesRead).toString('utf8');
        // Parse YAML explicitly. Never invoke gray-matter's JavaScript engine,
        // evaluate MDX, or call the store's recovery-on-read path from Git.
        const header = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(raw);
        if (
          !header ||
          /** @type {MatterWithEngines} */ (matter).engines.yaml.parse(
            header[1]
          )?.id !== id
        )
          throw problem('筆記身分或路徑已變更，請重新讀取目前筆記。');
      } finally {
        await handle.close();
      }
    }
    return value;
  }
  /** Read one proven historical note, never checkout or execute its content. */
  /**
   * @param {unknown} relativePath
   * @param {unknown} pageId
   * @param {unknown} commitId
   */
  async function noteVersion(relativePath, pageId, commitId) {
    if (typeof pageId !== 'string' || !pageId)
      throw problem('還原歷史需要目前筆記的穩定 ID。');
    const value = await pagePath(relativePath, pageId);
    if (typeof commitId !== 'string' || !/^[a-f0-9]{40,64}$/.test(commitId))
      throw problem('無效的提交版本。');
    const record = (await history(value)).commits.find(
      (item) => item.id === commitId
    );
    if (!record || !/\.mdx?$/.test(record.path))
      throw problem('此提交不在目前筆記的可還原歷史內。');
    const ctx = await context();
    const tree = await command(ctx.root, [
      'ls-tree',
      '-z',
      commitId,
      '--',
      record.path,
    ]);
    const entry = /^(100644|100755) blob [a-f0-9]{40,64}\t([^\0]+)\0$/.exec(
      tree
    );
    if (!entry || entry[2] !== record.path)
      throw problem('此版本不是可還原的一般筆記檔案。');
    const raw = await command(
      ctx.root,
      ['show', `${commitId}:${record.path}`],
      false,
      { utf8Fatal: true }
    );
    if (raw.includes('\0'))
      throw problem('此歷史內容不是可安全還原的 UTF-8 筆記。');
    const header = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(raw);
    /** @type {Record<string, any>} */
    let metadata = {};
    if (header) {
      try {
        metadata = /** @type {MatterWithEngines} */ (matter).engines.yaml.parse(
          header[1]
        );
      } catch {
        throw problem(
          '此版本的 YAML 無法安全讀取，未執行其他 frontmatter 語言。'
        );
      }
      if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata))
        throw problem('此版本的筆記屬性不是 YAML 物件。');
    } else if (raw.startsWith('---')) {
      throw problem('此版本沒有可安全辨識的 YAML 分界。');
    }
    if (metadata.id !== undefined && metadata.id !== pageId)
      throw problem('歷史版本的筆記 ID 不同，未將其他筆記還原到目前筆記。');
    return {
      id: commitId,
      path: record.path,
      notePath: record.path.startsWith('src/content/blog/')
        ? record.path.slice('src/content/blog/'.length)
        : slash(
            path.relative(
              path.join(ctx.roots[0].directory, 'pages'),
              path.join(ctx.root, record.path)
            )
          ),
      sourceHash: createHash('sha256').update(raw).digest('hex'),
      title: typeof metadata.title === 'string' ? metadata.title : null,
      markdown: header ? raw.slice(header[0].length) : raw,
      legacyIdentity: metadata.id === undefined,
    };
  }
  const commits = createWorkspaceGitCommits({
    context,
    command,
    eligible,
    safePath,
    ...commitHooks,
    workerGroup,
  });
  const api = {
    status,
    diff,
    history,
    commitDiff,
    pagePath,
    noteVersion,
    ...commits,
    applyCommit: (
      /** @type {Parameters<typeof commits.applyCommit>} */ ...args
    ) =>
      withWorkspaceSource(path.join(workspace, 'pages'), () =>
        commits.applyCommit(...args)
      ),
    recoverCommit: (
      /** @type {Parameters<typeof commits.recoverCommit>} */ ...args
    ) =>
      withWorkspaceSource(path.join(workspace, 'pages'), () =>
        commits.recoverCommit(...args)
      ),
    dismissCommit: (
      /** @type {Parameters<typeof commits.dismissCommit>} */ ...args
    ) =>
      withWorkspaceSource(path.join(workspace, 'pages'), () =>
        commits.dismissCommit(...args)
      ),
    ...createWorkspaceGitRemotePlans({
      context,
      command,
      workerGroup,
      pendingCommits: commits.pendingCommits,
      ...remoteHooks,
    }),
  };
  if (
    !workerGroup &&
    !Object.keys(commitHooks).length &&
    !Object.keys(remoteHooks).length
  ) {
    // Every method now runs in the commit worker and returns its JSON.
    for (const action of Object.keys(api))
      // biome-ignore format: keeps the JSDoc cast on `api`
      /** @type {Record<string, (...args: unknown[]) => Promise<any>>} */ (api)[action] = (/** @type {unknown[]} */ ...args) =>
        runGitCommitWorker({
          workspace,
          publications,
          action,
          args,
          gitTimeoutMs,
        });
  }
  return api;
}
