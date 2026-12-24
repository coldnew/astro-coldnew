// @ts-check
/** @import { GitSession, RemoteConfirmation, RemoteOperationServices, RemoteRecord } from './workspace-git-types' */
import { gitProcessGroupActive } from '../content/git-commit-worker.mjs';

/**
 * Transfer into an operation ref first; reconcile tracking with an explicit CAS.
 *
 * @param {RemoteOperationServices & { beforeFetch?: (record: RemoteRecord) => unknown, afterFetch?: (record: RemoteRecord) => unknown }} services
 */
export function createWorkspaceGitRemoteFetch({
  session,
  directory,
  read,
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
}) {
  const refFor = (/** @type {RemoteRecord} */ record) =>
    `refs/notes-remote/${record.plan.id}`;
  const oid = async (
    /** @type {GitSession} */ ctx,
    /** @type {string} */ ref
  ) =>
    (
      await command(
        ctx.root,
        ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`],
        true
      )
    )?.trim() ?? null;
  /** @param {RemoteRecord} record */
  async function stopped(record) {
    if (!record.workerGroup || record.workerGroup === workerGroup) return;
    if (await gitProcessGroupActive(record.workerGroup))
      throw fail(
        '先前遠端工作群組仍在執行，請等待並重新讀取；未重送。',
        'WORKSPACE_GIT_REMOTE_BUSY'
      );
  }
  /**
   * @param {GitSession} ctx
   * @param {RemoteRecord} record
   */
  async function finish(ctx, record) {
    const fetched = await oid(ctx, refFor(record));
    if (!fetched) {
      record.state = 'failed';
      record.message =
        '未找到完整取得版本的證據；未重送，請重新準備取得遠端記錄。';
      await write(ctx, record);
      return view(record);
    }
    record.result = { commit: fetched, trackingApplied: false };
    const tracking = await oid(ctx, record.plan.upstream);
    const symbolic = await command(
      ctx.root,
      ['symbolic-ref', '--quiet', record.plan.upstream],
      true
    );
    if (
      symbolic ||
      (tracking !== record.plan.tracking && tracking !== fetched)
    ) {
      record.state = 'needs-review';
      record.message =
        '版本已取得，但上游記錄被其他程序修改，未覆寫；請核對後重新讀取。';
      await write(ctx, record);
      return view(record);
    }
    if (tracking !== fetched) {
      await command(ctx.root, [
        '-c',
        'core.hooksPath=/dev/null',
        'update-ref',
        '--no-deref',
        '-m',
        `notes: fetch ${record.plan.id}`,
        record.plan.upstream,
        fetched,
        record.plan.tracking ?? '0'.repeat(fetched.length),
      ]);
    }
    record.state = 'succeeded';
    record.result.trackingApplied = true;
    record.message = '已取得指定上游版本並更新本機記錄；筆記與 HEAD 未變更。';
    await write(ctx, record);
    return view(record);
  }
  /** @param {RemoteConfirmation} confirmation */
  async function applyRemoteFetch({ id, token }) {
    const ctx = await session();
    await directory(ctx);
    return locked(ctx, async () => {
      const record = await read(ctx, id, token);
      if (record.plan.operation !== 'fetch')
        throw fail('此確認不是取得遠端記錄，未開始操作。');
      if (record.state === 'succeeded') return view(record);
      if (record.state !== 'prepared')
        throw fail(
          '此工作已開始或結束，未重送；請重新讀取或核對結果。',
          'WORKSPACE_GIT_REMOTE_UNCONFIRMED'
        );
      for (const previous of await allRecords(ctx)) {
        if (previous.state === 'applying')
          throw fail(
            '有先前遠端工作尚未核對，請先處理其結果。',
            'WORKSPACE_GIT_REMOTE_UNCONFIRMED'
          );
      }
      await checkRemotePlan({ id, token });
      const endpoint = await transport(ctx, record.plan);
      if (await oid(ctx, refFor(record)))
        throw fail('此工作已存在取得版本的證據，未覆寫或重送。');
      record.state = 'applying';
      record.workerGroup = workerGroup ?? null;
      record.startedAt = new Date().toISOString();
      await write(ctx, record);
      await beforeFetch?.(record);
      try {
        await command(
          ctx.root,
          [
            '-c',
            'core.hooksPath=/dev/null',
            '-c',
            'fetch.writeCommitGraph=false',
            '-c',
            'core.logAllRefUpdates=false',
            'fetch',
            '--no-tags',
            '--no-prune',
            '--no-prune-tags',
            '--no-recurse-submodules',
            '--no-write-fetch-head',
            '--no-auto-maintenance',
            '--refmap=',
            '--',
            endpoint,
            `${record.plan.targetRef}:${refFor(record)}`,
          ],
          false,
          { timeoutMs: 90000 }
        );
      } catch {
        // A terminal command may already have written the operation ref.
        // Reconcile local evidence only; never retry the transport here.
        return finish(ctx, record);
      }
      await afterFetch?.(record);
      return finish(ctx, record);
    });
  }
  /** @param {RemoteConfirmation} confirmation */
  async function recoverRemoteFetch({ id, token }) {
    const ctx = await session();
    await directory(ctx);
    return locked(ctx, async () => {
      const record = await read(ctx, id, token);
      if (record.plan.operation !== 'fetch')
        throw fail('此工作不是取得遠端記錄。');
      if (['succeeded', 'failed', 'cancelled'].includes(record.state))
        return view(record);
      if (!['applying', 'needs-review'].includes(record.state))
        throw fail('此工作尚未執行，不需要恢復。');
      await stopped(record);
      return finish(ctx, record);
    });
  }
  return { applyRemoteFetch, recoverRemoteFetch };
}
