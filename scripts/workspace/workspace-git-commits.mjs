// @ts-check
/** @import { GitCommand, GitCommandOptions, GitContext, MatterWithEngines } from './workspace-git-types' */
import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import {
  link,
  lstat,
  mkdir,
  open,
  readdir,
  realpath,
  rename,
  unlink,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';
import { atomicJson } from '../content/atomic-json.mjs';
import { ContentError } from '../content/content-errors.mjs';
import { gitProcessGroupActive } from '../content/git-commit-worker.mjs';
import { withWriterLock } from './writer-lock.mjs';

const digest = (/** @type {string | Buffer} */ bytes) =>
  createHash('sha256').update(bytes).digest('hex');
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const OID = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;
const HASH = /^[0-9a-f]{64}$/;
/**
 * @typedef {{ path: string, version: string | null, mode: string | null, blob: string | null }} CommitFile
 * @typedef {{ ino: number, dev: number }} LockOwner
 * @typedef {{
 *   version: number, id: string, root: string, ref: string, head: string | null,
 *   indexHash: string | null, tree: string, files: CommitFile[], state: string,
 *   createdAt: string, token?: string, commit?: string, messageHash?: string,
 *   newIndexHash?: string, workerGroup?: number, workerPid?: number,
 *   headLock?: LockOwner, lock?: LockOwner, reviewedAt?: string,
 * }} CommitRecord A commit preparation as stored in JSON; `read` validates it.
 * @typedef {GitContext & { gitDir: string, base: string, index: string }} CommitSession
 */
const planToken = (/** @type {CommitRecord} */ record) =>
  digest(
    JSON.stringify({
      version: record.version,
      id: record.id,
      root: record.root,
      ref: record.ref,
      head: record.head,
      indexHash: record.indexHash,
      tree: record.tree,
      files: record.files,
      createdAt: record.createdAt,
    })
  );
const MAX_FILE = 50 * 1024 * 1024,
  MAX_TOTAL = 100 * 1024 * 1024;
/**
 * @param {string} message
 * @param {string} [code]
 */
function fail(message, code = 'WORKSPACE_GIT_STALE') {
  const error = new ContentError(message, 409);
  error.code = code;
  return error;
}
/**
 * @param {string} file
 * @param {number} [limit]
 */
async function bytes(file, limit = MAX_TOTAL) {
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const before = await handle.stat();
    if (!before.isFile() || before.nlink !== 1 || before.size > limit)
      throw fail('來源不是獨立一般檔案或超過讀取上限。');
    /** @type {Buffer[]} */
    const chunks = [];
    let count = 0;
    for await (const chunk of handle.createReadStream({ autoClose: false })) {
      count += chunk.length;
      if (count > limit) throw fail('來源超過讀取上限。');
      chunks.push(chunk);
    }
    const after = await handle.stat();
    if (
      before.ino !== after.ino ||
      before.size !== after.size ||
      before.mtimeMs !== after.mtimeMs ||
      before.ctimeMs !== after.ctimeMs
    )
      throw fail('來源在讀取中變更，請重新準備提交。');
    return {
      data: Buffer.concat(chunks),
      mode: before.mode & 0o111 ? '100755' : '100644',
    };
  } finally {
    await handle.close();
  }
}
/** @param {string} file */
async function optionalBytes(file) {
  try {
    return (await bytes(file)).data;
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
      return null;
    throw error;
  }
}
const byteHash = (/** @type {Buffer | null} */ value) =>
  value === null ? null : digest(value);
/** @param {string} file */
async function directory(file) {
  await mkdir(file, { recursive: true, mode: 0o700 });
  const info = await lstat(file);
  if (
    !info.isDirectory() ||
    info.isSymbolicLink() ||
    (await realpath(file)) !== file
  )
    throw fail('Git 操作目錄不是可安全使用的獨立目錄。');
}

/**
 * Immutable candidate trees; only an explicit apply switches a branch/index.
 *
 * @param {{
 *   context: () => Promise<GitContext>,
 *   command: GitCommand,
 *   eligible: (ctx: GitContext, value: unknown) => boolean,
 *   safePath: (ctx: GitContext, value: unknown) => Promise<string>,
 *   afterRef?: (record: CommitRecord) => unknown,
 *   beforeRef?: (record: CommitRecord) => unknown,
 *   workerGroup?: number,
 * }} services
 */
export function createWorkspaceGitCommits({
  context,
  command,
  eligible,
  safePath,
  afterRef,
  beforeRef,
  workerGroup,
}) {
  /** @param {CommitRecord} record */
  async function stopped(record) {
    if (!record.workerGroup || record.workerGroup === workerGroup) return;
    if (!Number.isSafeInteger(record.workerGroup) || record.workerGroup <= 1)
      throw fail('Git 工作群組無法辨識，請人工核對。');
    if (!(await gitProcessGroupActive(record.workerGroup))) return;
    throw fail(
      '先前的 Git 工作群組仍存在，未收尾或釋放鎖；請等待並重新讀取狀態。',
      'WORKSPACE_GIT_COMMIT_BUSY'
    );
  }
  /**
   * @param {CommitSession} ctx
   * @param {string} id
   */
  async function cleanLog(ctx, id) {
    const file = path.join(ctx.base, id, 'ref-transaction', 'logs', 'HEAD');
    try {
      if ((await realpath(path.dirname(file))) === path.dirname(file))
        await unlink(file);
    } catch {
      /* Derived reflog alias only; never hide an already-confirmed commit. */
    }
  }
  /** @returns {Promise<CommitSession>} */
  async function session() {
    const ctx = await context();
    const gitDir = await realpath(
      (await command(ctx.root, ['rev-parse', '--absolute-git-dir'])).trim()
    );
    const base = path.join(gitDir, 'notes-workspace-operations');
    return { ...ctx, gitDir, base, index: path.join(gitDir, 'index') };
  }
  /**
   * @param {CommitSession} ctx
   * @param {string[]} args
   * @param {GitCommandOptions} [options]
   */
  const run = (ctx, args, options = {}) =>
    command(
      ctx.root,
      [
        '-c',
        'core.hooksPath=/dev/null',
        '-c',
        'core.splitIndex=false',
        ...args,
      ],
      false,
      options
    );
  /** @param {CommitSession} ctx */
  async function tip(ctx) {
    const ref = (
      await command(ctx.root, ['symbolic-ref', '--quiet', 'HEAD'], true)
    )?.trim();
    const head =
      (
        await command(
          ctx.root,
          ['rev-parse', '--verify', '--quiet', 'HEAD'],
          true
        )
      )?.trim() ?? null;
    if (!ref?.startsWith('refs/heads/'))
      throw fail('目前是分離 HEAD，請先切換到分支再提交。');
    await run(ctx, ['check-ref-format', ref]);
    return { ref, head };
  }
  /** @param {CommitSession} ctx */
  async function idle(ctx) {
    for (const name of [
      'MERGE_HEAD',
      'CHERRY_PICK_HEAD',
      'REVERT_HEAD',
      'rebase-apply',
      'rebase-merge',
      'sequencer',
      'index.lock',
      'HEAD.lock',
    ]) {
      try {
        await lstat(path.join(ctx.gitDir, name));
      } catch (error) {
        if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
          continue;
        throw error;
      }
      throw fail(
        'Git 有未完成操作、衝突或 index 鎖；請先核對，再重新準備提交。',
        'WORKSPACE_GIT_BUSY'
      );
    }
    if ((await run(ctx, ['ls-files', '--unmerged'])).trim())
      throw fail('Git index 有未解決的衝突，未準備提交。');
  }
  /**
   * @param {CommitSession} ctx
   * @param {string} index
   * @param {CommitFile[]} files
   */
  async function overlay(ctx, index, files) {
    const options = { env: { GIT_INDEX_FILE: index } };
    for (const file of files) {
      if (file.blob)
        await run(
          ctx,
          [
            'update-index',
            '--add',
            '--cacheinfo',
            `${file.mode},${file.blob},${file.path}`,
          ],
          options
        );
      else
        await run(
          ctx,
          ['update-index', '--force-remove', '--', file.path],
          options
        );
    }
  }
  /**
   * @param {CommitSession} ctx
   * @param {string} value
   */
  async function source(ctx, value) {
    const file = await safePath(ctx, value);
    try {
      const result = await bytes(file, MAX_FILE);
      return { ...result, version: digest(result.data) };
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
        return { data: null, version: null, mode: null };
      throw error;
    }
  }
  /**
   * @param {CommitSession} ctx
   * @param {unknown} id
   * @param {boolean} [verify] also check the commit object against the plan
   * @returns {Promise<CommitRecord>}
   */
  async function read(ctx, id, verify = false) {
    // `test` reads a non-string id as its string form, which the pattern refuses.
    if (!UUID.test(/** @type {string} */ (id ?? '')))
      throw fail('無效的 Git 提交確認。');
    const raw = await bytes(path.join(ctx.base, `${id}.json`), 512 * 1024);
    /** @type {CommitRecord} */
    const record = JSON.parse(raw.data.toString('utf8'));
    if (
      !record ||
      typeof record !== 'object' ||
      record.version !== 1 ||
      record.id !== id ||
      record.root !== ctx.root ||
      !['prepared', 'applying', 'committed', 'cancelled', 'reviewed'].includes(
        record.state
      ) ||
      !HASH.test(/** @type {string} */ (record.token)) ||
      record.token !== planToken(record) ||
      !OID.test(record.tree) ||
      (record.head !== null && !OID.test(record.head)) ||
      !record.ref?.startsWith('refs/heads/') ||
      !Array.isArray(record.files) ||
      !record.files.length ||
      record.files.length > 100 ||
      record.files.some(
        (file) =>
          !eligible(ctx, file.path) ||
          (file.version !== null && !HASH.test(file.version)) ||
          (file.blob !== null && !OID.test(file.blob)) ||
          ![null, '100644', '100755'].includes(file.mode)
      )
    )
      throw fail(
        'Git 提交紀錄無法辨識，已保留，請先人工核對。',
        'WORKSPACE_GIT_RECORD_INVALID'
      );
    await run(ctx, ['check-ref-format', record.ref]);
    if (
      record.state !== 'prepared' &&
      (!OID.test(record.commit ?? '') ||
        !HASH.test(record.messageHash ?? '') ||
        !HASH.test(record.newIndexHash ?? ''))
    )
      throw fail(
        'Git 提交紀錄缺少可核對的版本，已保留，未修改 Git。',
        'WORKSPACE_GIT_RECORD_INVALID'
      );
    if (record.commit && !OID.test(record.commit))
      throw fail('Git 提交紀錄損壞，請人工核對。');
    if (record.commit && verify) {
      const [tree, parents] = (
        await run(ctx, [
          'show',
          '--no-show-signature',
          '--no-patch',
          '--format=%T%x00%P',
          record.commit,
        ])
      )
        .trimEnd()
        .split('\0');
      if (tree !== record.tree || parents !== (record.head ?? ''))
        throw fail('提交物件與原準備版本不符，未修改 Git。');
    }
    return record;
  }
  /** @param {unknown} paths the source paths to commit */
  async function prepareCommit(paths) {
    if (
      !Array.isArray(paths) ||
      !paths.length ||
      paths.length > 100 ||
      paths.some((value) => typeof value !== 'string') ||
      new Set(paths).size !== paths.length
    )
      throw fail('請選擇 1 至 100 個不重複的來源檔案。');
    const ctx = await session();
    await idle(ctx);
    const start = await tip(ctx),
      indexHash = byteHash(await optionalBytes(ctx.index));
    // The editor renames files before Git staging. Pair only a proven same-ID
    // deleted HEAD path; never pull an unrelated live file into the selection.
    const selected = new Set(paths);
    const pagesRoot = path.join(ctx.roots[0].directory, 'pages');
    const prefix = path.relative(ctx.root, pagesRoot).split(path.sep).join('/');
    const noteId = (/** @type {string} */ raw) => {
      const header = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(raw);
      if (!header) return null;
      try {
        const id = /** @type {MatterWithEngines} */ (matter).engines.yaml.parse(
          header[1]
        )?.id;
        return typeof id === 'string' ? id : null;
      } catch {
        return null;
      }
    };
    if (
      start.head &&
      paths.some(
        (value) => value.startsWith(`${prefix}/`) && /\.mdx?$/.test(value)
      )
    ) {
      const index = await source(ctx, `${prefix}/.paths.json`);
      if (index.data) {
        /** @type {{ version?: unknown, redirects?: Record<string, { id?: unknown, target?: unknown } | null> }} */
        const redirects = JSON.parse(index.data.toString('utf8'));
        if (
          redirects.version !== 1 ||
          !redirects.redirects ||
          typeof redirects.redirects !== 'object' ||
          Array.isArray(redirects.redirects)
        )
          throw fail('筆記路徑索引無法驗證，請先核對來源。');
        for (const value of paths.filter(
          (value) => value.startsWith(`${prefix}/`) && /\.mdx?$/.test(value)
        )) {
          const captured = await source(ctx, value);
          if (!captured.data) continue;
          const id = noteId(captured.data.toString('utf8'));
          if (!id) continue;
          const relative = value.slice(prefix.length + 1);
          for (const [old, entry] of Object.entries(redirects.redirects)) {
            if (
              !entry ||
              entry.id !== id ||
              entry.target !== relative ||
              old === relative
            )
              continue;
            const oldPath = `${prefix}/${old}`;
            if (selected.has(oldPath)) continue;
            const previous = await source(ctx, oldPath);
            const tracked = await run(ctx, [
              'ls-tree',
              '-z',
              start.head,
              '--',
              oldPath,
            ]);
            if (!tracked) continue;
            const oldBody = await run(ctx, [
              'show',
              `${start.head}:${oldPath}`,
            ]);
            if (noteId(oldBody) !== id) continue;
            if (previous.data !== null)
              throw fail(
                '改名的原路徑已有其他來源；請明確選取並核對兩個路徑，不猜測覆寫。'
              );
            selected.add(oldPath);
          }
        }
      }
    }
    if (selected.size > 100)
      throw fail('含改名來源的範圍超過 100 個檔案，請分批準備。');
    const id = randomUUID(),
      folder = path.join(ctx.base, id),
      candidate = path.join(folder, 'tree.index');
    await directory(ctx.base);
    await directory(folder);
    /** @type {CommitFile[]} */
    const files = [];
    let total = 0;
    for (const value of [...selected].sort()) {
      const captured = await source(ctx, value);
      total += captured.data?.length ?? 0;
      if (total > MAX_TOTAL)
        throw fail('本次選取來源超過 100 MiB，請分批提交。');
      const blob =
        captured.data === null
          ? null
          : (
              await run(
                ctx,
                ['hash-object', '-w', `--path=${value}`, '--stdin'],
                {
                  input: captured.data,
                }
              )
            ).trim();
      files.push({
        path: value,
        version: captured.version,
        mode: captured.mode,
        blob,
      });
    }
    const env = { GIT_INDEX_FILE: candidate };
    await run(
      ctx,
      ['read-tree', ...(start.head ? [start.head] : ['--empty'])],
      { env }
    );
    await overlay(ctx, candidate, files);
    const tree = (await run(ctx, ['write-tree'], { env })).trim();
    const oldTree =
      start.head ??
      (
        await run(ctx, ['hash-object', '-w', '-t', 'tree', '--stdin'], {
          input: '',
        })
      ).trim();
    const diff = await run(ctx, [
      'diff',
      '--no-ext-diff',
      '--no-textconv',
      '--no-color',
      oldTree,
      tree,
      '--',
      ...files.map((file) => file.path),
    ]);
    if (!diff) throw fail('選定的磁碟版本與 HEAD 相同，沒有可提交的變更。');
    /** @type {CommitRecord} */
    const record = {
      version: 1,
      id,
      root: ctx.root,
      ...start,
      indexHash,
      tree,
      files,
      state: 'prepared',
      createdAt: new Date().toISOString(),
    };
    record.token = planToken(record);
    if (
      JSON.stringify(await tip(ctx)) !== JSON.stringify(start) ||
      byteHash(await optionalBytes(ctx.index)) !== indexHash
    )
      throw fail('HEAD 或暫存區已變更，請重新準備提交。');
    for (const file of files)
      if ((await source(ctx, file.path)).version !== file.version)
        throw fail('來源已變更，請重新準備提交。');
    await atomicJson(path.join(ctx.base, `${id}.json`), record);
    return {
      id,
      token: record.token,
      head: record.head,
      ref: record.ref,
      files: files.map(({ path, version, mode }) => ({ path, version, mode })),
      diff,
    };
  }
  /**
   * @param {CommitSession} ctx
   * @param {CommitRecord} record
   */
  async function state(ctx, record) {
    const current = await tip(ctx);
    const index = byteHash(await optionalBytes(ctx.index));
    return {
      ref: current.ref,
      head: current.head,
      index,
      refMatches: current.ref === record.ref && current.head === record.commit,
      indexMatches: index === record.newIndexHash,
    };
  }
  /**
   * A parsed request body; `read` refuses any `id` that is not a UUID before
   * it names a file.
   *
   * @param {{ id: string, token: unknown, message: unknown }} confirmation
   */
  async function applyCommit({ id, token, message }) {
    if (
      typeof message !== 'string' ||
      !message.trim() ||
      message.length > 10000 ||
      message.includes('\0')
    )
      throw fail('請填寫 1 至 10000 字元的提交訊息。');
    const ctx = await session();
    await directory(ctx.base);
    return withWriterLock(
      ctx.base,
      async () => {
        const record = await read(ctx, id, true);
        if (record.token !== token) throw fail('提交確認不符，請重新準備。');
        const messageHash = digest(message.trim());
        if (record.messageHash && record.messageHash !== messageHash)
          throw fail('此確認已綁定其他提交訊息，請核對原要求。');
        if (record.state === 'committed')
          return { id, commit: record.commit, replayed: true };
        if (record.state === 'cancelled' || record.state === 'reviewed')
          throw fail('此提交準備已取消，請重新選檔。');
        if (record.state === 'applying') {
          throw fail(
            '上次提交結果尚待核對，未重送；請檢查 HEAD、index 與原提交紀錄。',
            'WORKSPACE_GIT_COMMIT_UNCONFIRMED'
          );
        }
        await idle(ctx);
        if (workerGroup) {
          record.workerGroup = workerGroup;
          record.workerPid = process.pid;
          await atomicJson(path.join(ctx.base, `${id}.json`), record);
        }
        if (
          JSON.stringify(await tip(ctx)) !==
            JSON.stringify({ ref: record.ref, head: record.head }) ||
          byteHash(await optionalBytes(ctx.index)) !== record.indexHash
        )
          throw fail('HEAD 或暫存區已變更，請重新準備提交。');
        for (const file of record.files) {
          const actual = await source(ctx, file.path);
          if (actual.version !== file.version || actual.mode !== file.mode)
            throw fail('來源已變更，請重新準備提交。');
        }
        const folder = path.join(ctx.base, id);
        await directory(folder);
        const nextIndex = path.join(folder, 'next.index');
        const currentIndex = await optionalBytes(ctx.index);
        if (currentIndex)
          await writeFile(nextIndex, currentIndex, { mode: 0o600 });
        else
          await run(ctx, ['read-tree', '--empty'], {
            env: { GIT_INDEX_FILE: nextIndex },
          });
        await overlay(ctx, nextIndex, record.files);
        const nextBytes = (await bytes(nextIndex)).data;
        record.newIndexHash = digest(nextBytes);
        const commit = (
          await run(ctx, [
            '-c',
            'commit.gpgSign=false',
            'commit-tree',
            record.tree,
            ...(record.head ? ['-p', record.head] : []),
            '-m',
            message.trim(),
          ])
        ).trim();
        if (!OID.test(commit))
          throw fail('未取得可驗證的 Git commit，未切換 HEAD。');
        const indexLock = path.join(ctx.gitDir, 'index.lock');
        const headLockPath = path.join(ctx.gitDir, 'HEAD.lock');
        /** @type {import('node:fs/promises').FileHandle | null | undefined} */
        let handle;
        /** @type {import('node:fs').Stats | undefined} */
        let owned;
        /** @type {import('node:fs/promises').FileHandle | null | undefined} */
        let headHandle;
        /** @type {import('node:fs').Stats | null | undefined} */
        let headOwned;
        try {
          record.state = 'applying';
          record.commit = commit;
          record.messageHash = messageHash;
          await atomicJson(path.join(ctx.base, `${id}.json`), record);
          headHandle = await open(headLockPath, 'wx', 0o600);
          headOwned = await headHandle.stat();
          record.headLock = { ino: headOwned.ino, dev: headOwned.dev };
          await atomicJson(path.join(ctx.base, `${id}.json`), record);
          handle = await open(indexLock, 'wx', 0o600);
          owned = await handle.stat();
          record.lock = { ino: owned.ino, dev: owned.dev };
          await atomicJson(path.join(ctx.base, `${id}.json`), record);
          if (byteHash(await optionalBytes(ctx.index)) !== record.indexHash)
            throw fail('暫存區在確認後變更，未提交。');
          await handle.writeFile(nextBytes);
          await handle.sync();
          await beforeRef?.(record);
          if (
            JSON.stringify(await tip(ctx)) !==
            JSON.stringify({ ref: record.ref, head: record.head })
          )
            throw fail('HEAD 已變更，未切換分支版本。');
          for (const file of record.files)
            if ((await source(ctx, file.path)).version !== file.version)
              throw fail('來源已再度變更，未切換 HEAD。');
          // Keep the real symbolic HEAD locked while Git performs the shared
          // branch CAS through an isolated administrative HEAD. This avoids Git's
          // duplicate implicit HEAD update when a transaction also verifies HEAD.
          const refDirectory = path.join(folder, 'ref-transaction');
          await directory(refDirectory);
          const common = await realpath(
            (
              await run(ctx, [
                'rev-parse',
                '--path-format=absolute',
                '--git-common-dir',
              ])
            ).trim()
          );
          await writeFile(path.join(refDirectory, 'commondir'), `${common}\n`, {
            mode: 0o600,
          });
          await writeFile(
            path.join(refDirectory, 'HEAD'),
            `ref: ${record.ref}\n`,
            { mode: 0o600 }
          );
          const realLogs = path.join(ctx.gitDir, 'logs');
          const temporaryLogs = path.join(refDirectory, 'logs');
          await directory(realLogs);
          await directory(temporaryLogs);
          const headLog = path.join(realLogs, 'HEAD');
          const logHandle = await open(
            headLog,
            constants.O_WRONLY |
              constants.O_APPEND |
              constants.O_CREAT |
              constants.O_NOFOLLOW,
            0o600
          );
          await logHandle.close();
          const logInfo = await lstat(headLog);
          if (!logInfo.isFile() || logInfo.isSymbolicLink())
            throw fail('HEAD reflog 不是一般檔案，未提交。');
          await link(headLog, path.join(temporaryLogs, 'HEAD'));
          await run(
            ctx,
            [
              'update-ref',
              '-m',
              `commit: ${message.trim().split('\n')[0]}`,
              record.ref,
              commit,
              record.head ?? '0'.repeat(commit.length),
            ],
            { env: { GIT_DIR: refDirectory, GIT_WORK_TREE: ctx.root } }
          );
          await afterRef?.(record);
          await handle.close();
          handle = null;
          await rename(indexLock, ctx.index);
          const dir = await open(ctx.gitDir, 'r');
          try {
            await dir.sync();
          } finally {
            await dir.close();
          }
          await headHandle.close();
          headHandle = null;
          await unlink(headLockPath);
          headOwned = null;
          record.state = 'committed';
          await atomicJson(path.join(ctx.base, `${id}.json`), record);
          await cleanLog(ctx, id);
          return { id, commit, replayed: false };
        } catch (cause) {
          throw fail(
            `Git 提交尚未全部確認；來源沒有被覆寫，請先核對結果，不要重新建立相同提交。${/** @type {Error} */ (cause).message ?? ''}`,
            'WORKSPACE_GIT_COMMIT_UNCONFIRMED'
          );
        } finally {
          await handle?.close();
          await headHandle?.close();
          if (headOwned) {
            const info = await lstat(headLockPath).catch(() => null);
            if (info?.ino === headOwned.ino && info.dev === headOwned.dev)
              await unlink(headLockPath);
          }
          // Retain the complete lock and receipt after a possible ref switch.
          // Before an applying receipt exists, remove only the lock we created.
          if (owned && record.state === 'prepared') {
            const info = await lstat(indexLock).catch(() => null);
            if (info?.ino === owned.ino && info.dev === owned.dev)
              await unlink(indexLock);
          }
        }
      },
      {
        name: '.workspace-writer.sqlite',
        label: 'Git 提交',
        codePrefix: 'WORKSPACE_GIT_COMMIT',
      }
    );
  }
  async function pendingCommits() {
    const ctx = await session();
    let names;
    try {
      names = await readdir(ctx.base);
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
        return [];
      throw error;
    }
    const items = [];
    for (const name of names.filter((name) => name.endsWith('.json'))) {
      const record = await read(ctx, name.slice(0, -5));
      if (record.state === 'applying') {
        await read(ctx, record.id, true);
        items.push({
          id: record.id,
          token: record.token,
          commit: record.commit,
          files: record.files.map((file) => file.path),
          ...(await state(ctx, record)),
        });
      }
    }
    return items;
  }
  /** @param {{ id: string, token: unknown }} confirmation */
  async function recoverCommit({ id, token }) {
    const ctx = await session();
    return withWriterLock(
      ctx.base,
      async () => {
        const record = await read(ctx, id, true);
        if (record.token !== token) throw fail('核對要求已變更，請重新讀取。');
        if (record.state === 'committed' || record.state === 'cancelled')
          return { id, commit: record.commit, state: record.state };
        if (record.state !== 'applying')
          throw fail('這份準備尚未開始提交，沒有待恢復的寫入。');
        await stopped(record);
        const current = await state(ctx, record);
        const headLockPath = path.join(ctx.gitDir, 'HEAD.lock');
        const headInfo = await lstat(headLockPath).catch((error) => {
          if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
            return null;
          throw error;
        });
        if (
          headInfo &&
          (!headInfo.isFile() ||
            headInfo.nlink !== 1 ||
            headInfo.ino !== record.headLock?.ino ||
            headInfo.dev !== record.headLock?.dev)
        )
          throw fail('HEAD.lock 不屬於這次操作，未修改。');
        const lockPath = path.join(ctx.gitDir, 'index.lock');
        const info = await lstat(lockPath).catch((error) => {
          if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
            return null;
          throw error;
        });
        if (
          info &&
          (!info.isFile() ||
            info.nlink !== 1 ||
            info.isSymbolicLink() ||
            info.ino !== record.lock?.ino ||
            info.dev !== record.lock?.dev)
        )
          throw fail('index.lock 不屬於這次操作，未修改；請先人工核對。');
        if (current.refMatches && current.indexMatches) {
          if (info) await unlink(lockPath);
          record.state = 'committed';
        } else if (
          current.ref === record.ref &&
          current.head === record.head &&
          current.index === record.indexHash
        ) {
          if (info) await unlink(lockPath);
          record.state = 'cancelled';
        } else if (current.refMatches && current.index === record.indexHash) {
          const next = (await bytes(path.join(ctx.base, id, 'next.index')))
            .data;
          if (digest(next) !== record.newIndexHash)
            throw fail('準備的 index 已變更，未覆寫目前 index。');
          const handle = await open(
            lockPath,
            info ? constants.O_RDWR | constants.O_NOFOLLOW : 'wx',
            0o600
          );
          try {
            const locked = await handle.stat();
            if (info && (locked.ino !== info.ino || locked.dev !== info.dev))
              throw fail('index 鎖在核對中改變，未繼續。');
            if (
              byteHash(await optionalBytes(ctx.index)) !== record.indexHash ||
              !(await state(ctx, record)).refMatches
            )
              throw fail('Git 狀態在核對中改變，未繼續。');
            await handle.truncate(0);
            await handle.writeFile(next);
            await handle.sync();
          } finally {
            await handle.close();
          }
          await rename(lockPath, ctx.index);
          record.state = 'committed';
        } else
          throw fail(
            'HEAD 或 index 已有其他操作，未套用舊資料；請先人工核對。'
          );
        const folder = await open(ctx.gitDir, 'r');
        try {
          await folder.sync();
        } finally {
          await folder.close();
        }
        if (headInfo) await unlink(headLockPath);
        await atomicJson(path.join(ctx.base, `${id}.json`), record);
        await cleanLog(ctx, id);
        return { id, commit: record.commit, state: record.state };
      },
      {
        name: '.workspace-writer.sqlite',
        label: 'Git 提交核對',
        codePrefix: 'WORKSPACE_GIT_COMMIT',
      }
    );
  }
  /** @param {{ id: string, token: unknown, expectedHead: unknown, expectedIndex: unknown, expectedRef: unknown }} confirmation */
  async function dismissCommit({
    id,
    token,
    expectedHead,
    expectedIndex,
    expectedRef,
  }) {
    const ctx = await session();
    return withWriterLock(
      ctx.base,
      async () => {
        const record = await read(ctx, id, true);
        if (record.token !== token || record.state !== 'applying')
          throw fail('待核對要求已變更，未停止追蹤。');
        await stopped(record);
        const current = await state(ctx, record);
        if (
          current.head !== expectedHead ||
          current.ref !== expectedRef ||
          current.index !== expectedIndex
        )
          throw fail('HEAD 或暫存區在檢視後變更，請重新讀取後再核對。');
        const owned = [];
        for (const [
          name,
          owner,
        ] of /** @type {[string, LockOwner | undefined][]} */ ([
          ['HEAD.lock', record.headLock],
          ['index.lock', record.lock],
        ])) {
          const file = path.join(ctx.gitDir, name);
          const info = await lstat(file).catch((error) => {
            if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
              return null;
            throw error;
          });
          if (!info) continue;
          if (
            !info.isFile() ||
            info.nlink !== 1 ||
            info.isSymbolicLink() ||
            info.ino !== owner?.ino ||
            info.dev !== owner?.dev
          )
            throw fail('有不屬於本次操作的 Git 鎖，未刪除，請人工核對。');
          owned.push(file);
        }
        for (const file of owned) await unlink(file);
        record.state = 'reviewed';
        record.reviewedAt = new Date().toISOString();
        await atomicJson(path.join(ctx.base, `${id}.json`), record);
        await cleanLog(ctx, id);
        return { id, state: 'reviewed' };
      },
      {
        name: '.workspace-writer.sqlite',
        label: 'Git 提交人工核對',
        codePrefix: 'WORKSPACE_GIT_COMMIT',
      }
    );
  }
  return {
    prepareCommit,
    applyCommit,
    pendingCommits,
    recoverCommit,
    dismissCommit,
  };
}
