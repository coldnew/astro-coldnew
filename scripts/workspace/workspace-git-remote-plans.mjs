// @ts-check
/** @import { GitCommand, GitContext, GitSession, RemoteConfirmation, RemotePlan, RemoteRecord, RemoteView } from './workspace-git-types' */
import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import {
  lstat,
  mkdir,
  open,
  readdir,
  realpath,
  unlink,
} from 'node:fs/promises';
import path from 'node:path';
import { atomicJson } from '../content/atomic-json.mjs';
import { ContentError } from '../content/content-errors.mjs';
import { processGroupActive } from '../process-group.mjs';
import { createWorkspaceGitPullPreview } from './workspace-git-pull-preview.mjs';
import { verifyWorkspaceGitPull } from './workspace-git-pull-verify.mjs';
import { createWorkspaceGitRemoteFetch } from './workspace-git-remote-fetch.mjs';
import { createWorkspaceGitRemotePush } from './workspace-git-remote-push.mjs';
import {
  recoverWorkspaceTransition,
  runWorkspaceTransition,
  withWorkspaceSource,
} from './workspace-transition.mjs';
import { withWriterLock } from './writer-lock.mjs';

const hash = (/** @type {string | Buffer} */ value) =>
  createHash('sha256').update(value).digest('hex');
const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const OID = /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/;
const HASH = /^[a-f0-9]{64}$/;
const operations = new Set(['fetch', 'push', 'pull', 'create-branch']);
/**
 * @param {string} message
 * @param {string} [code]
 */
function fail(message, code = 'WORKSPACE_GIT_REMOTE_STALE') {
  const error = new ContentError(message, 409);
  error.code = code;
  return error;
}
/**
 * @param {string} file
 * @param {number} [limit]
 */
async function bytes(file, limit = 1024 * 1024) {
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.nlink !== 1 || info.size > limit)
      throw fail('Git 遠端工作紀錄不是可讀取的一般檔案或超過上限。');
    const buffer = Buffer.alloc(info.size + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead !== info.size) throw fail('Git 遠端工作紀錄在讀取中改變。');
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}
/** @param {string} value */
function destination(value) {
  if (
    !value ||
    [...value].some(
      (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127
    )
  )
    throw fail('遠端位置無法明確辨識，請先檢查 Git 設定。');
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    const url = new URL(value);
    if (!['https:', 'http:', 'ssh:', 'git:', 'file:'].includes(url.protocol))
      throw fail('此遠端傳輸方式尚不支援，請在 Git 中操作。');
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = '';
    return url.toString();
  }
  if (value.includes('::'))
    throw fail('此遠端 helper 尚不支援，請在 Git 中操作。');
  return value.replace(/^[^/@:]+@(?=[^/:]+:)/, '');
}

/**
 * Previews never connect. Explicit fetch/push actions own their transfers.
 *
 * @param {{
 *   context: () => Promise<GitContext>,
 *   command: GitCommand,
 *   workerGroup?: number,
 *   pendingCommits: () => Promise<unknown[]>,
 *   beforeFetch?: (record: RemoteRecord) => unknown,
 *   afterFetch?: (record: RemoteRecord) => unknown,
 *   beforePush?: (record: RemoteRecord) => unknown,
 *   afterPush?: (record: RemoteRecord) => unknown,
 * }} services
 */
export function createWorkspaceGitRemotePlans({
  context,
  command,
  workerGroup,
  pendingCommits,
  beforeFetch,
  afterFetch,
  beforePush,
  afterPush,
}) {
  const pullPreview = createWorkspaceGitPullPreview({ command, fail });
  /** @returns {Promise<GitSession>} */
  async function session() {
    const ctx = await context();
    const gitDir = await realpath(
      (await command(ctx.root, ['rev-parse', '--absolute-git-dir'])).trim()
    );
    return {
      ...ctx,
      gitDir,
      base: path.join(gitDir, 'notes-remote-operations'),
    };
  }
  /** @param {GitSession} ctx */
  async function directory(ctx) {
    await mkdir(ctx.base, { recursive: true, mode: 0o700 });
    const info = await lstat(ctx.base);
    if (
      !info.isDirectory() ||
      info.isSymbolicLink() ||
      (await realpath(ctx.base)) !== ctx.base
    )
      throw fail('Git 遠端工作目錄不是獨立的一般目錄。');
  }
  /**
   * @param {GitSession} ctx
   * @param {string} operation
   * @param {any} [input] the request body, or a stored plan to re-check
   */
  async function snapshot(ctx, operation, input) {
    const inspection =
      operation === 'pull'
        ? { env: { GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1' } }
        : {};
    const ref = (
      await command(ctx.root, ['symbolic-ref', '--quiet', 'HEAD'], true)
    )?.trim();
    if (!ref?.startsWith('refs/heads/'))
      throw fail('目前是分離 HEAD，請先切換到分支。');
    const raw = await command(ctx.root, [
      'for-each-ref',
      '--format=%(refname)%00%(objectname)%00%(upstream)%00%(upstream:remotename)%00%(upstream:remoteref)',
      '--',
      ref,
    ]);
    let [actualRef, head, upstream, remote, targetRef] = raw
      .trimEnd()
      .split('\0');
    if (actualRef !== ref || !OID.test(head ?? ''))
      throw fail('目前分支尚無可同步的提交。');
    const selection =
      operation === 'create-branch'
        ? input
        : operation === 'fetch'
          ? input?.selection
          : undefined;
    let selected;
    if (selection !== undefined || operation === 'create-branch') {
      remote = selection?.remote;
      const branch =
        selection?.branch ??
        (typeof selection?.targetRef === 'string'
          ? selection.targetRef.slice('refs/heads/'.length)
          : undefined);
      if (
        typeof remote !== 'string' ||
        !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(remote) ||
        typeof branch !== 'string' ||
        !branch ||
        branch.length > 255
      )
        throw fail('請明確指定遠端與分支名稱。');
      targetRef = `refs/heads/${branch}`;
      upstream = `refs/remotes/${remote}/${branch}`;
      if (operation === 'fetch') {
        const mappings = (
          await command(
            ctx.root,
            ['config', '--get-all', `remote.${remote}.fetch`],
            true
          )
        )?.trim();
        if (
          mappings !== `+refs/heads/*:refs/remotes/${remote}/*` &&
          mappings !== `refs/heads/*:refs/remotes/${remote}/*`
        )
          throw fail('此遠端的追蹤規則不是標準映射，請先在 Git 中核對。');
        selected = { remote, branch };
      }
    }
    if (
      !upstream ||
      !remote ||
      remote === '.' ||
      remote.startsWith('-') ||
      /\s/.test(remote)
    )
      throw fail(
        '請先為目前分支設定明確的遠端上游；本機分支上游不進行遠端同步。'
      );
    if (!targetRef?.startsWith('refs/heads/'))
      throw fail('上游不是明確的遠端分支，未準備操作。');
    if (!upstream.startsWith('refs/remotes/'))
      throw fail('上游記錄不在遠端 tracking 範圍，未準備操作。');
    await command(ctx.root, ['check-ref-format', targetRef]);
    const urls = (
      await command(ctx.root, [
        'remote',
        'get-url',
        ...(['push', 'create-branch'].includes(operation) ? ['--push'] : []),
        '--all',
        '--',
        remote,
      ])
    )
      .replace(/\n$/, '')
      .split('\n');
    if (urls.length !== 1)
      throw fail('遠端具有多個位置，無法用單一預覽確認，請在 Git 中操作。');
    const target = destination(urls[0]);
    const configHash = hash(
      await command(ctx.root, ['config', '--null', '--list'])
    );
    const tracking =
      (
        await command(
          ctx.root,
          ['rev-parse', '--verify', '--quiet', `${upstream}^{commit}`],
          true,
          inspection
        )
      )?.trim() ?? null;
    if (tracking !== null && !OID.test(tracking))
      throw fail('上游版本無法辨識。');
    if (operation === 'pull' && !tracking)
      throw fail('尚無上游本機記錄，請先明確取得遠端版本。');
    const counts = tracking
      ? (
          await command(
            ctx.root,
            [
              ...(operation === 'pull' ? ['-c', 'core.commitGraph=false'] : []),
              'rev-list',
              '--left-right',
              '--count',
              `${head}...${tracking}`,
              '--',
            ],
            false,
            inspection
          )
        ).trim()
      : null;
    if (counts !== null && !/^\d+\s+\d+$/.test(counts))
      throw fail('版本數量無法核對。');
    const [ahead, behind] = counts
      ? counts.split(/\s+/).map(Number)
      : [null, null];
    const status = await command(ctx.root, [
      'status',
      '--porcelain=v1',
      '-z',
      '--untracked-files=all',
    ]);
    if (operation === 'pull' && status)
      throw fail(
        '整個 repository 有未提交或未追蹤內容；請先儲存並提交或自行整理，再準備拉取。'
      );
    if (operation === 'pull' && ahead)
      throw fail('本機有獨有提交，未準備快轉拉取；不自動合併或覆寫。');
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
      throw fail('Git 有尚未完成的操作或鎖，請先核對。');
    }
    if ((await command(ctx.root, ['ls-files', '--unmerged'])).trim())
      throw fail('Git index 有未解決的衝突。');
    const captured = {
      ...(selected ? { selection: selected } : {}),
      ref,
      head,
      upstream,
      remote,
      targetRef,
      target,
      endpointsHash: hash(JSON.stringify(urls)),
      configHash,
      tracking,
      ahead,
      behind,
      worktreeHash: hash(status),
      dirty: Boolean(status),
      indexHash: hash(
        await bytes(path.join(ctx.gitDir, 'index'), 50 * 1024 * 1024)
      ),
    };
    return {
      ...captured,
      ...(operation === 'pull'
        ? {
            // A pull without a tracking commit was refused above.
            pull: await pullPreview(
              ctx,
              /** @type {{ head: string, tracking: string }} */ (captured)
            ),
          }
        : {}),
    };
  }
  const token = (/** @type {RemotePlan} */ plan) => hash(JSON.stringify(plan));
  /** @returns {RemoteView} */
  const view = (/** @type {RemoteRecord} */ record) => ({
    ...record.plan,
    token: record.token,
    state: record.state,
    ...(record.message ? { message: record.message } : {}),
    ...(record.result ? { result: record.result } : {}),
  });
  /**
   * @param {GitSession} ctx
   * @param {unknown} id
   * @param {unknown} [expectedToken]
   * @returns {Promise<RemoteRecord>}
   */
  async function read(ctx, id, expectedToken) {
    if (
      // `test` reads a non-string value as its string form, which the
      // patterns refuse.
      !UUID.test(/** @type {string} */ (id ?? '')) ||
      (expectedToken !== undefined &&
        !HASH.test(/** @type {string} */ (expectedToken)))
    )
      throw fail('無效的遠端操作確認。');
    await directory(ctx);
    /** @type {RemoteRecord} */
    let record;
    try {
      record = JSON.parse(
        (await bytes(path.join(ctx.base, `${id}.json`))).toString('utf8')
      );
    } catch {
      throw fail('遠端工作紀錄無法讀取，已保留原檔供核對。');
    }
    if (
      record?.plan?.version !== 1 ||
      record.plan.id !== id ||
      record.plan.root !== ctx.root ||
      !operations.has(record.plan.operation) ||
      ![
        'prepared',
        'cancelled',
        'applying',
        'succeeded',
        'failed',
        'needs-review',
        'reviewed',
      ].includes(record.state) ||
      (record.workerGroup !== undefined &&
        record.workerGroup !== null &&
        (!Number.isSafeInteger(record.workerGroup) ||
          record.workerGroup <= 1)) ||
      (record.result &&
        (!OID.test(record.result.commit ?? '') ||
          typeof record.result.trackingApplied !== 'boolean')) ||
      (record.remoteBefore !== undefined &&
        record.remoteBefore !== null &&
        !OID.test(record.remoteBefore)) ||
      (record.phase !== undefined &&
        !['observing', 'sending'].includes(record.phase)) ||
      (record.trackingBefore !== undefined &&
        record.trackingBefore !== null &&
        (typeof record.trackingBefore !== 'object' ||
          Array.isArray(record.trackingBefore) ||
          Object.keys(record.trackingBefore).length > 64 ||
          Object.entries(record.trackingBefore).some(
            ([ref, oid]) =>
              !ref.startsWith('refs/remotes/') ||
              ref.includes('..') ||
              (oid !== null && !OID.test(oid))
          ))) ||
      (record.result?.remoteCommit !== undefined &&
        record.result.remoteCommit !== null &&
        !OID.test(record.result.remoteCommit)) ||
      !HASH.test(record.token ?? '') ||
      (expectedToken !== undefined && record.token !== expectedToken) ||
      record.token !== token(record.plan)
    )
      throw fail('遠端工作紀錄與預覽不符，未開始操作。');
    return record;
  }
  /**
   * @param {string} operation
   * @param {any} input the request body
   */
  async function prepareRemote(operation, input) {
    if (!operations.has(operation)) throw fail('不支援的 Git 遠端操作。');
    const ctx = await session();
    const captured = await snapshot(ctx, operation, input);
    if (
      JSON.stringify(await snapshot(ctx, operation, input)) !==
      JSON.stringify(captured)
    )
      throw fail('Git 版本或設定在準備中變更，請重新準備。');
    await directory(ctx);
    /** @type {RemotePlan} */
    const plan = {
      version: 1,
      id: randomUUID(),
      root: ctx.root,
      operation: /** @type {RemotePlan['operation']} */ (operation),
      scope: 'repository',
      createdAt: new Date().toISOString(),
      ...captured,
    };
    /** @type {RemoteRecord} */
    const record = { plan, token: token(plan), state: 'prepared' };
    const size = Buffer.byteLength(JSON.stringify(record, null, 2)) + 1;
    if (size > 1000 * 1024)
      throw fail('完整預覽超過工作紀錄大小上限，未建立部分清單。');
    return locked(ctx, async () => {
      const names = (await readdir(ctx.base)).filter(isRecordName);
      // Leave space for the final receipts and the worker's 4 MiB response.
      let total = size + (names.length + 1) * 512;
      if (names.length >= 900)
        throw fail('遠端工作紀錄已達上限，請先清理已結案的紀錄。');
      for (const name of names) {
        const stat = await lstat(path.join(ctx.base, name));
        if (!stat.isFile()) throw fail('遠端工作紀錄無法核對。');
        total += stat.size;
        if (total > 3 * 1024 * 1024)
          throw fail('遠端工作紀錄空間不足，請先清理已結案的紀錄。');
      }
      await atomicJson(path.join(ctx.base, `${plan.id}.json`), record);
      return view(record);
    });
  }
  /** @param {RemoteConfirmation} confirmation */
  async function checkRemotePlan({ id, token: expectedToken }) {
    if (!HASH.test(/** @type {string} */ (expectedToken ?? '')))
      throw fail('無效的遠端操作確認。');
    const ctx = await session();
    const record = await read(ctx, id, expectedToken);
    if (record.state !== 'prepared') throw fail('此遠端操作預覽已取消。');
    const current = await snapshot(ctx, record.plan.operation, record.plan);
    for (const [key, value] of Object.entries(current))
      if (JSON.stringify(record.plan[key]) !== JSON.stringify(value))
        throw fail(
          'Git 版本、工作樹或遠端設定已變更，請重新準備；未開始操作。'
        );
    return view(record);
  }
  /** @param {RemoteConfirmation} confirmation */
  async function cancelRemotePlan({ id, token: expectedToken }) {
    if (!HASH.test(/** @type {string} */ (expectedToken ?? '')))
      throw fail('無效的遠端操作確認。');
    const ctx = await session();
    await directory(ctx);
    return withWriterLock(
      ctx.base,
      async () => {
        const record = await read(ctx, id, expectedToken);
        if (!['prepared', 'cancelled'].includes(record.state))
          throw fail('此工作已開始，不能取消紀錄；請先核對執行結果。');
        if (record.state !== 'cancelled') {
          const cancel = async () => {
            record.state = 'cancelled';
            await atomicJson(path.join(ctx.base, `${id}.json`), record);
          };
          if (record.plan.operation === 'pull')
            await withWorkspaceSource(
              path.join(ctx.roots[0].directory, 'pages'),
              cancel
            );
          else await cancel();
        }
        return view(record);
      },
      {
        name: '.writer.sqlite',
        label: 'Git 遠端工作紀錄',
        codePrefix: 'WORKSPACE_GIT_REMOTE',
      }
    );
  }
  const isRecordName = (/** @type {string} */ name) =>
    name.endsWith('.json') && UUID.test(name.slice(0, -5));
  /**
   * @param {GitSession} ctx
   * @returns {Promise<RemoteRecord[]>}
   */
  async function allRecords(ctx) {
    let names;
    try {
      const info = await lstat(ctx.base);
      if (
        !info.isDirectory() ||
        info.isSymbolicLink() ||
        (await realpath(ctx.base)) !== ctx.base
      )
        throw fail('Git 遠端工作目錄無法核對。');
      names = await readdir(ctx.base);
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
        return [];
      throw error;
    }
    if (names.length > 1000) throw fail('遠端工作紀錄過多，請先核對。');
    /** @type {RemoteRecord[]} */
    const result = [];
    for (const name of names.filter(isRecordName)) {
      const record = await read(ctx, name.slice(0, -5));
      result.push(record);
    }
    return result;
  }
  async function remotePlans({ includeCancelled = false } = {}) {
    const ctx = await session();
    return (await allRecords(ctx))
      .filter((record) => includeCancelled || record.state !== 'cancelled')
      .map(view)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  /**
   * @param {GitSession} ctx
   * @param {RemotePlan} plan
   */
  async function transport(ctx, plan) {
    const urls = (
      await command(ctx.root, [
        'remote',
        'get-url',
        ...(['push', 'create-branch'].includes(plan.operation)
          ? ['--push']
          : []),
        '--all',
        '--',
        plan.remote,
      ])
    )
      .replace(/\n$/, '')
      .split('\n');
    if (
      urls.length !== 1 ||
      hash(JSON.stringify(urls)) !== plan.endpointsHash ||
      hash(await command(ctx.root, ['config', '--null', '--list'])) !==
        plan.configHash
    )
      throw fail('遠端傳輸設定已變更，未開始操作。');
    const url = urls[0];
    const endpoint =
      /^[a-z][a-z0-9+.-]*:\/\//i.test(url) || /^[^/]+:/.test(url)
        ? url
        : path.resolve(ctx.root, url);
    // get-url expands insteadOf once. Refuse a second rewrite so the argv URL
    // cannot silently resolve to a different destination from the preview.
    const actual = (
      await command(ctx.root, ['ls-remote', '--get-url', '--', endpoint])
    ).replace(/\n$/, '');
    if (actual !== endpoint)
      throw fail('遠端網址有連鎖改寫，無法使用此預覽；請先整理 Git 設定。');
    return endpoint;
  }
  /**
   * @template T
   * @param {GitSession} ctx
   * @param {() => T | Promise<T>} operation
   */
  const locked = (ctx, operation) =>
    withWriterLock(ctx.base, operation, {
      name: '.writer.sqlite',
      label: 'Git 遠端工作紀錄',
      codePrefix: 'WORKSPACE_GIT_REMOTE',
    });
  const write = async (
    /** @type {GitSession} */ ctx,
    /** @type {RemoteRecord} */ record
  ) => {
    record.updatedAt = new Date().toISOString();
    await atomicJson(path.join(ctx.base, `${record.plan.id}.json`), record);
  };
  const fetch = createWorkspaceGitRemoteFetch({
    session,
    directory,
    read: async (
      /** @type {GitSession} */ ctx,
      /** @type {unknown} */ id,
      /** @type {unknown} */ token
    ) => {
      if (!HASH.test(/** @type {string} */ (token ?? '')))
        throw fail('無效的遠端操作確認。');
      return read(ctx, id, token);
    },
    write,
    view,
    locked,
    checkRemotePlan,
    command,
    transport,
    allRecords,
    fail,
    workerGroup,
    beforeFetch,
    afterFetch,
  });
  const push = createWorkspaceGitRemotePush({
    session,
    directory,
    read: async (
      /** @type {GitSession} */ ctx,
      /** @type {unknown} */ id,
      /** @type {unknown} */ token
    ) => {
      if (!HASH.test(/** @type {string} */ (token ?? '')))
        throw fail('無效的遠端操作確認。');
      return read(ctx, id, token);
    },
    write,
    view,
    locked,
    checkRemotePlan,
    command,
    transport,
    allRecords,
    fail,
    workerGroup,
    beforePush,
    afterPush,
  });
  /** @param {RemoteConfirmation} confirmation */
  async function applyRemotePull({ id, token: expectedToken }) {
    if (!workerGroup || !HASH.test(/** @type {string} */ (expectedToken ?? '')))
      throw fail('拉取需要有效的獨立工作程序與確認。');
    const ctx = await session();
    await directory(ctx);
    return locked(ctx, async () => {
      const record = await read(ctx, id, expectedToken);
      const plan = record.plan;
      if (plan.operation !== 'pull' || !plan.pull)
        throw fail('此紀錄不是拉取預覽。');
      if (record.state === 'succeeded') return view(record);
      if (record.state !== 'prepared')
        throw fail('拉取已開始或已取消，未重送快轉。');
      if (plan.head === plan.pull.to) throw fail('目前分支已是候選版本。');
      const root = path.join(ctx.roots[0].directory, 'pages');
      const raw = {
        env: { GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1' },
      };
      await runWorkspaceTransition(
        root,
        // `read` accepted only a UUID id and a hash token.
        {
          id: /** @type {string} */ (id),
          token: /** @type {string} */ (expectedToken),
          workerGroup,
        },
        async () => {
          record.state = 'applying';
          record.workerGroup = workerGroup;
          await write(ctx, record);
          await command(
            ctx.root,
            [
              '-c',
              'core.hooksPath=/dev/null',
              '-c',
              'submodule.recurse=false',
              '-c',
              'merge.autostash=false',
              '-c',
              'core.autocrlf=false',
              'merge',
              '--ff-only',
              '--no-overwrite-ignore',
              plan.pull.to,
            ],
            false,
            raw
          );
        },
        () =>
          verifyWorkspaceGitPull(
            command,
            ctx,
            // A pull plan carries `ref` and `pull`, checked above.
            /** @type {Parameters<typeof verifyWorkspaceGitPull>[2]} */ (plan)
          ),
        async () => {
          if ((await pendingCommits()).length)
            throw fail('有尚未核對的 Git 提交，請先確認提交結果再拉取。');
          await checkRemotePlan({ id, token: expectedToken });
          const paths = [
            ...new Set(
              plan.pull.changes.flatMap(
                (/** @type {{ path: string, original?: string }} */ change) => [
                  change.path,
                  ...(change.original ? [change.original] : []),
                ]
              )
            ),
          ];
          if (!paths.length) return;
          for (const source of [[], [`--source=${plan.pull.to}`]]) {
            const values = (
              await command(
                ctx.root,
                [
                  'check-attr',
                  ...source,
                  '-z',
                  '--stdin',
                  'filter',
                  'working-tree-encoding',
                  'ident',
                  'eol',
                ],
                false,
                {
                  ...raw,
                  input: `${paths.join('\0')}\0`,
                  maxOutputBytes: 16 * 1024 * 1024,
                }
              )
            ).split('\0');
            if (
              values.length !== paths.length * 12 + 1 ||
              values.some(
                (value, index) =>
                  index % 3 === 2 && !['unspecified', 'unset'].includes(value)
              )
            )
              throw fail('候選路徑使用 checkout 轉換，無法核對原始檔案。');
          }
        }
      );
      record.state = 'succeeded';
      record.result = { commit: plan.pull.to, trackingApplied: false };
      await write(ctx, record);
      return view(record);
    });
  }
  /** @param {RemoteConfirmation} confirmation */
  async function recoverRemotePull({ id, token: expectedToken }) {
    if (!workerGroup || !HASH.test(/** @type {string} */ (expectedToken ?? '')))
      throw fail('核對拉取需要有效的獨立工作程序與確認。');
    const ctx = await session();
    await directory(ctx);
    return locked(ctx, async () => {
      const record = await read(ctx, id, expectedToken);
      const plan = record.plan;
      if (plan.operation !== 'pull' || !plan.pull)
        throw fail('此紀錄不是拉取預覽。');
      if (['succeeded', 'failed'].includes(record.state)) return view(record);
      if (!['prepared', 'applying'].includes(record.state))
        throw fail('此拉取紀錄無法核對。');
      let applied = false;
      await recoverWorkspaceTransition(
        path.join(ctx.roots[0].directory, 'pages'),
        // `read` accepted only a UUID id and a hash token.
        {
          id: /** @type {string} */ (id),
          token: /** @type {string} */ (expectedToken),
          workerGroup,
        },
        async (marker) => {
          if (record.state === 'prepared' && !marker) return false;
          if (
            record.state === 'applying' &&
            (!record.workerGroup ||
              (marker && marker.workerGroup !== record.workerGroup) ||
              (!marker && (await processGroupActive(record.workerGroup))))
          )
            return false;
          if (record.state === 'applying') {
            applied = await verifyWorkspaceGitPull(
              command,
              ctx,
              /** @type {Parameters<typeof verifyWorkspaceGitPull>[2]} */ (plan)
            );
            if (applied) return true;
          }
          const current = await snapshot(ctx, 'pull');
          return Object.entries(current).every(
            ([key, value]) =>
              JSON.stringify(plan[key]) === JSON.stringify(value)
          );
        },
        { allowMissing: record.state === 'applying' }
      );
      record.state = applied ? 'succeeded' : 'failed';
      if (applied)
        record.result = { commit: plan.pull.to, trackingApplied: false };
      else record.message = '已核對原本分支與工作樹，這次拉取未完成。';
      await write(ctx, record);
      return view(record);
    });
  }
  /**
   * @param {GitSession} ctx
   * @param {unknown} id
   */
  async function cleanupCandidate(ctx, id) {
    const record = await read(ctx, id);
    if (
      !['succeeded', 'failed', 'cancelled', 'reviewed'].includes(
        record.state
      ) ||
      (record.workerGroup && (await processGroupActive(record.workerGroup)))
    )
      throw fail('遠端工作仍在執行或待核對，不能清理。');
    const ref = `refs/notes-remote/${id}`;
    if (await command(ctx.root, ['symbolic-ref', '--quiet', ref], true))
      throw fail('證據 ref 指向其他 ref，不能清理。');
    const oid = (
      await command(ctx.root, ['rev-parse', '--verify', '--quiet', ref], true, {
        env: { GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1' },
      })
    )?.trim();
    if (
      oid &&
      (record.plan.operation !== 'fetch' || oid !== record.result?.commit)
    )
      throw fail('證據 ref 與工作紀錄不符，不能清理。');
    const preview = {
      id,
      state: record.state,
      operation: record.plan.operation,
      evidence: oid ? { ref, oid } : null,
    };
    return { ...preview, token: hash(JSON.stringify([record, preview])) };
  }
  /** @param {{ id: unknown }} input */
  async function prepareRemoteCleanup({ id }) {
    const ctx = await session();
    await directory(ctx);
    return locked(ctx, () => cleanupCandidate(ctx, id));
  }
  /** @param {RemoteConfirmation} confirmation */
  async function applyRemoteCleanup({ id, token: expectedToken }) {
    const ctx = await session();
    await directory(ctx);
    return locked(ctx, async () => {
      const preview = await cleanupCandidate(ctx, id);
      if (preview.token !== expectedToken)
        throw fail('清理預覽已變更，請重新核對。');
      if (preview.evidence) {
        const { ref, oid } = preview.evidence;
        await command(ctx.root, [
          '-c',
          'core.hooksPath=/dev/null',
          'update-ref',
          '--no-deref',
          '-d',
          ref,
          oid,
        ]);
      }
      await unlink(path.join(ctx.base, `${id}.json`));
      return { id, removed: true };
    });
  }
  /**
   * @param {GitSession} ctx
   * @param {{ name: unknown, url: unknown }} input
   */
  async function remoteSetupCandidate(ctx, { name, url }) {
    if (
      typeof name !== 'string' ||
      !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(name)
    )
      throw fail('請輸入有效的 Git 遠端名稱。');
    if (
      typeof url !== 'string' ||
      url.length > 2048 ||
      [...url].some(
        (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127
      )
    )
      throw fail('請輸入有效的遠端位置。');
    if (!path.isAbsolute(url) || url.startsWith('//')) {
      let parsed;
      try {
        parsed = new URL(url);
      } catch {
        throw fail('遠端位置須為 HTTPS、SSH 網址或本機絕對路徑。');
      }
      if (
        !['https:', 'ssh:'].includes(parsed.protocol) ||
        !parsed.hostname ||
        parsed.password ||
        (parsed.protocol === 'https:' && parsed.username) ||
        parsed.search ||
        parsed.hash
      )
        throw fail('遠端網址不得包含密碼、HTTPS 使用者資訊、查詢參數或片段。');
      url = parsed.href;
    }
    const remotes = (await command(ctx.root, ['remote'])).trim().split('\n');
    if (remotes.includes(name)) throw fail('此遠端名稱已存在，未變更設定。');
    const actual =
      // Checked to be a string above (or replaced by the parsed href).
      (
        await command(ctx.root, [
          'ls-remote',
          '--get-url',
          '--',
          /** @type {string} */ (url),
        ])
      ).replace(/\n$/, '');
    if (actual !== url) throw fail('遠端位置會被 Git 設定改寫，請先核對。');
    const preview = { root: ctx.root, name, url };
    const config = await command(ctx.root, ['config', '--null', '--list']);
    return { ...preview, token: hash(JSON.stringify([preview, config])) };
  }
  /** @param {{ name: unknown, url: unknown }} input */
  async function prepareRemoteSetup(input) {
    return remoteSetupCandidate(await session(), input);
  }
  /** @param {{ name: unknown, url: unknown, token?: unknown }} input */
  async function applyRemoteSetup(input) {
    if (!HASH.test(/** @type {string} */ (input.token ?? '')))
      throw fail('無效的遠端設定確認。');
    const ctx = await session();
    await directory(ctx);
    return locked(ctx, async () => {
      const preview = await remoteSetupCandidate(ctx, input);
      if (preview.token !== input.token)
        throw fail('Git 遠端設定已變更，請重新預覽。');
      await command(ctx.root, [
        'remote',
        'add',
        '--',
        preview.name,
        preview.url,
      ]);
      return { name: preview.name, url: preview.url, configured: true };
    });
  }
  /**
   * @param {GitSession} ctx
   * @param {{ remote: unknown, branch: unknown }} input
   */
  async function upstreamCandidate(ctx, { remote, branch }) {
    if (
      typeof remote !== 'string' ||
      !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(remote) ||
      typeof branch !== 'string' ||
      !branch ||
      branch.length > 255
    )
      throw fail('請指定 Git 遠端與分支。');
    const ref = (
      await command(ctx.root, ['symbolic-ref', '--quiet', 'HEAD'], true)
    )?.trim();
    if (!ref?.startsWith('refs/heads/')) throw fail('請先切換到本機分支。');
    const target = `refs/remotes/${remote}/${branch}`;
    await command(ctx.root, ['check-ref-format', target]);
    if (!(await command(ctx.root, ['remote'])).split('\n').includes(remote))
      throw fail('指定的 Git 遠端不存在。');
    const oid = (
      await command(
        ctx.root,
        ['rev-parse', '--verify', '--quiet', `${target}^{commit}`],
        true,
        {
          env: { GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1' },
        }
      )
    )?.trim();
    if (!OID.test(oid ?? '')) throw fail('此分支尚無本機遠端記錄。');
    const current = (
      await command(ctx.root, [
        'for-each-ref',
        '--format=%(upstream)',
        '--',
        ref,
      ])
    ).trim();
    const config = await command(ctx.root, ['config', '--null', '--list']);
    const preview = {
      root: ctx.root,
      ref,
      remote,
      branch,
      target,
      oid,
      current,
    };
    return { ...preview, token: hash(JSON.stringify([preview, config])) };
  }
  /** @param {{ remote: unknown, branch: unknown }} input */
  async function prepareRemoteUpstream(input) {
    return upstreamCandidate(await session(), input);
  }
  /** @param {{ remote: unknown, branch: unknown, token?: unknown }} input */
  async function applyRemoteUpstream(input) {
    if (!HASH.test(/** @type {string} */ (input.token ?? '')))
      throw fail('無效的上游設定確認。');
    const ctx = await session();
    await directory(ctx);
    return locked(ctx, async () => {
      const preview = await upstreamCandidate(ctx, input);
      if (preview.token !== input.token)
        throw fail('上游或 Git 設定已變更，請重新預覽。');
      await command(ctx.root, [
        'branch',
        `--set-upstream-to=${preview.target}`,
        '--',
        preview.ref.slice('refs/heads/'.length),
      ]);
      return { ...preview, configured: true };
    });
  }
  return {
    prepareRemote,
    checkRemotePlan,
    cancelRemotePlan,
    remotePlans,
    applyRemotePull,
    recoverRemotePull,
    prepareRemoteSetup,
    applyRemoteSetup,
    prepareRemoteUpstream,
    applyRemoteUpstream,
    prepareRemoteCleanup,
    applyRemoteCleanup,
    ...fetch,
    ...push,
  };
}
