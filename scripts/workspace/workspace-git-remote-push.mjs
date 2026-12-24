// @ts-check
/** @import { GitSession, RemoteConfirmation, RemoteOperationServices, RemoteRecord } from './workspace-git-types' */
import { lstat } from 'node:fs/promises';
import path from 'node:path';
import { gitProcessGroupActive } from '../content/git-commit-worker.mjs';

const OID = /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/;
const TRACKING_LIMIT = 64;
const RAW = { env: { GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1' } };

/**
 * A frozen commit/ref is sent once. Recovery observes the remote; never resends.
 *
 * @param {RemoteOperationServices & { beforePush?: (record: RemoteRecord) => unknown, afterPush?: (record: RemoteRecord) => unknown }} services
 */
export function createWorkspaceGitRemotePush({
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
  beforePush,
  afterPush,
}) {
  /**
   * @param {GitSession} ctx
   * @param {string} endpoint
   * @param {string} ref
   */
  async function observe(ctx, endpoint, ref) {
    const raw = (
      await command(ctx.root, ['ls-remote', '--refs', '--', endpoint, ref])
    ).trim();
    if (!raw) return null;
    const parts = raw.split('\t');
    if (
      parts.length !== 2 ||
      parts[1] !== ref ||
      !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(parts[0])
    )
      throw fail('遠端版本回應無法核對，未判定推送成功。');
    return parts[0];
  }
  /**
   * @param {GitSession} ctx
   * @param {string} older
   * @param {string} newer
   */
  async function ancestor(ctx, older, newer) {
    if (older === newer) return true;
    const grafts = (
      await command(ctx.root, ['rev-parse', '--git-path', 'info/grafts'])
    ).trim();
    try {
      await lstat(path.resolve(ctx.root, grafts));
      return false;
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT')
        throw error;
    }
    // A missing remote object is not evidence of ancestry. No implicit fetch.
    if (
      !(await command(
        ctx.root,
        ['rev-parse', '--verify', '--quiet', `${newer}^{commit}`],
        true,
        RAW
      ))
    )
      return false;
    if (
      !(await command(
        ctx.root,
        ['rev-parse', '--verify', '--quiet', `${older}^{commit}`],
        true,
        RAW
      ))
    )
      return false;
    return (
      (await command(
        ctx.root,
        [
          '-c',
          'core.commitGraph=false',
          'merge-base',
          '--is-ancestor',
          older,
          newer,
        ],
        true,
        RAW
      )) !== null
    );
  }
  // Git >= 2.56 opportunistically moves refs/remotes/* when the push URL
  // equals a configured url/pushurl. A push never applies tracking here: the
  // fetch source may differ, and upstream records come from an explicit fetch.
  /** @param {GitSession} ctx */
  async function trackingRefs(ctx) {
    const raw = await command(ctx.root, [
      'for-each-ref',
      '--format=%(refname)%00%(objectname)',
      'refs/remotes/',
    ]);
    /** @type {Map<string, string>} */
    const refs = new Map();
    for (const line of raw.split('\n')) {
      const [name, oid] = line.split('\0');
      if (name && OID.test(oid ?? '')) refs.set(name, oid);
    }
    return refs;
  }
  /**
   * @param {GitSession} ctx
   * @param {Map<string, string>} refs
   * @param {string} targetRef
   */
  async function trackingCandidates(ctx, refs, targetRef) {
    const branch = targetRef.replace(/^refs\/heads\//, '');
    const names = (await command(ctx.root, ['remote']))
      .split('\n')
      .filter(Boolean);
    if (names.length > TRACKING_LIMIT) return null;
    return Object.fromEntries(
      names.map((name) => {
        const ref = `refs/remotes/${name}/${branch}`;
        return [ref, refs.get(ref) ?? null];
      })
    );
  }
  /**
   * @param {GitSession} ctx
   * @param {RemoteRecord} record
   * @param {Map<string, string>} [before] tracking refs read before this push
   */
  async function restoreTracking(ctx, record, before) {
    const saved =
      before ??
      /** @type {Map<string, string | null>} */ (
        new Map(Object.entries(record.trackingBefore ?? {}))
      );
    if (!before && !record.trackingBefore) return;
    const now = await trackingRefs(ctx);
    const names = new Set([...saved.keys(), ...(before ? now.keys() : [])]);
    for (const ref of names) {
      const old = saved.get(ref) ?? null;
      if (now.get(ref) !== record.plan.head || old === record.plan.head)
        continue;
      // CAS from the pushed commit only; a concurrent fetch result stays.
      await command(
        ctx.root,
        [
          '-c',
          'core.logAllRefUpdates=false',
          'update-ref',
          '--no-deref',
          ...(old
            ? [ref, old, record.plan.head]
            : ['-d', ref, record.plan.head]),
        ],
        true
      );
    }
  }
  /**
   * @param {GitSession} ctx
   * @param {RemoteRecord} record
   * @param {string} endpoint
   * @param {Map<string, string>} [trackingBefore]
   */
  async function verify(ctx, record, endpoint, trackingBefore) {
    await restoreTracking(ctx, record, trackingBefore);
    let remoteCommit;
    try {
      if ((await transport(ctx, record.plan)) !== endpoint)
        throw fail('傳輸位置已變更。');
      remoteCommit = await observe(ctx, endpoint, record.plan.targetRef);
    } catch {
      record.state = 'needs-review';
      record.message =
        '無法連線核對遠端結果；未判定成功，也未重送。請明確連線核對推送結果。';
      await write(ctx, record);
      return view(record);
    }
    record.result = {
      commit: record.plan.head,
      remoteCommit,
      trackingApplied: false,
      verifiedAt: new Date().toISOString(),
    };
    const knownRemote =
      remoteCommit &&
      (await command(
        ctx.root,
        ['rev-parse', '--verify', '--quiet', `${remoteCommit}^{commit}`],
        true,
        RAW
      ));
    if (remoteCommit && (await ancestor(ctx, record.plan.head, remoteCommit))) {
      record.state = 'succeeded';
      record.message =
        '已連線確認指定遠端分支包含本次提交。本機上游記錄請另行取得，不代表已部署。';
    } else if (
      record.phase === 'observing' ||
      knownRemote ||
      remoteCommit === record.remoteBefore
    ) {
      record.state = 'failed';
      record.message =
        remoteCommit === record.remoteBefore
          ? '遠端目前仍為先前版本，未證實推送完成；未重送。請核對原因後重新準備。'
          : '已核對目前遠端歷史不含本次提交；未判定成功，也未重送。請整理版本後重新準備。';
    } else {
      record.state = 'needs-review';
      record.message =
        '遠端版本已改變，尚無本次提交已接受的完整證據；未覆寫或重送，請核對。';
    }
    await write(ctx, record);
    return view(record);
  }
  /**
   * @param {RemoteConfirmation} confirmation
   * @param {'push' | 'create-branch'} operation
   */
  async function applyPush({ id, token }, operation) {
    const ctx = await session();
    await directory(ctx);
    return locked(ctx, async () => {
      const record = await read(ctx, id, token);
      if (record.plan.operation !== operation)
        throw fail('此確認不是推送，未開始操作。');
      if (record.state === 'succeeded') return view(record);
      if (record.state !== 'prepared')
        throw fail(
          '此推送已開始或結束，未重送；請明確連線核對結果。',
          'WORKSPACE_GIT_REMOTE_UNCONFIRMED'
        );
      for (const previous of await allRecords(ctx))
        if (
          previous.state === 'applying' ||
          (['push', 'create-branch'].includes(previous.plan.operation) &&
            previous.state === 'needs-review')
        )
          throw fail(
            '有先前遠端工作尚未核對，請先處理其結果。',
            'WORKSPACE_GIT_REMOTE_UNCONFIRMED'
          );
      await checkRemotePlan({ id, token });
      const endpoint = await transport(ctx, record.plan);
      record.state = 'applying';
      record.phase = 'observing';
      record.workerGroup = workerGroup ?? null;
      record.startedAt = new Date().toISOString();
      await write(ctx, record);
      const remoteBefore = await observe(ctx, endpoint, record.plan.targetRef);
      record.remoteBefore = remoteBefore;
      await write(ctx, record);
      if (
        operation === 'create-branch'
          ? remoteBefore !== null
          : !remoteBefore ||
            !(await ancestor(ctx, remoteBefore, record.plan.head))
      ) {
        record.state = 'failed';
        record.message =
          operation === 'create-branch'
            ? '指定遠端分支已存在，未建立或更新。'
            : remoteBefore
              ? '遠端版本不是本次提交的已知祖先；拒絕非快轉推送，請先取得並整理遠端版本。'
              : '指定遠端分支不存在；本次不會猜測建立或重建分支。';
        await write(ctx, record);
        return view(record);
      }
      if (remoteBefore === record.plan.head)
        return verify(ctx, record, endpoint);
      const trackingBefore = await trackingRefs(ctx);
      record.trackingBefore = await trackingCandidates(
        ctx,
        trackingBefore,
        record.plan.targetRef
      );
      record.phase = 'sending';
      await write(ctx, record);
      await beforePush?.(record);
      try {
        if ((await transport(ctx, record.plan)) !== endpoint)
          throw fail('傳輸位置已變更。');
      } catch {
        record.state = 'failed';
        record.message = '傳輸設定在核對遠端後改變，未開始推送；請重新準備。';
        await write(ctx, record);
        return view(record);
      }
      try {
        await command(
          ctx.root,
          [
            '-c',
            'core.hooksPath=/dev/null',
            '-c',
            'core.logAllRefUpdates=false',
            'push',
            '--porcelain',
            '--no-mirror',
            '--no-follow-tags',
            '--no-force',
            // CAS an already proven raw fast-forward. A deletion or update
            // after observation must not turn this into branch creation or
            // a different update. Never use an implicit lease or '+' refspec.
            `--force-with-lease=${record.plan.targetRef}:${remoteBefore ?? ''}`,
            '--recurse-submodules=no',
            '--no-verify',
            '--',
            endpoint,
            `${record.plan.head}:${record.plan.targetRef}`,
          ],
          false,
          { timeoutMs: 90000, ...RAW }
        );
      } catch {
        return verify(ctx, record, endpoint, trackingBefore);
      }
      await afterPush?.(record);
      return verify(ctx, record, endpoint, trackingBefore);
    });
  }
  /** @param {RemoteConfirmation} confirmation */
  async function recoverRemotePush({ id, token }) {
    const ctx = await session();
    await directory(ctx);
    return locked(ctx, async () => {
      const record = await read(ctx, id, token);
      if (!['push', 'create-branch'].includes(record.plan.operation))
        throw fail('此工作不是推送。');
      if (
        ['succeeded', 'failed', 'cancelled', 'reviewed'].includes(record.state)
      )
        return view(record);
      if (!['applying', 'needs-review'].includes(record.state))
        throw fail('此推送尚未開始，不需要核對執行結果。');
      if (
        record.workerGroup &&
        record.workerGroup !== workerGroup &&
        (await gitProcessGroupActive(record.workerGroup))
      )
        throw fail(
          '先前推送工作群組仍在執行，請等待並重新讀取；未重送。',
          'WORKSPACE_GIT_REMOTE_BUSY'
        );
      let endpoint;
      try {
        endpoint = await transport(ctx, record.plan);
      } catch {
        record.state = 'needs-review';
        record.message =
          '原傳輸設定已改變，無法使用舊預覽連線核對；結果仍未確認，未重送。可還原設定後再核對，或明確結束追蹤並保留未確認紀錄。';
        await write(ctx, record);
        return view(record);
      }
      return verify(ctx, record, endpoint);
    });
  }
  /** @param {RemoteConfirmation & { acknowledge?: unknown }} confirmation */
  async function reviewRemotePush({ id, token, acknowledge }) {
    if (acknowledge !== true)
      throw fail('請明確確認結束追蹤；這不代表遠端已接受提交。');
    const ctx = await session();
    await directory(ctx);
    return locked(ctx, async () => {
      const record = await read(ctx, id, token);
      if (!['push', 'create-branch'].includes(record.plan.operation))
        throw fail('此工作不是推送。');
      if (record.state === 'reviewed') return view(record);
      if (record.state !== 'needs-review')
        throw fail('只有已停止且結果待確認的推送可以結束追蹤。');
      if (
        record.workerGroup &&
        record.workerGroup !== workerGroup &&
        (await gitProcessGroupActive(record.workerGroup))
      )
        throw fail(
          '推送工作群組仍在執行，不能結束追蹤。',
          'WORKSPACE_GIT_REMOTE_BUSY'
        );
      record.state = 'reviewed';
      record.reviewedAt = new Date().toISOString();
      record.message =
        '已明確結束追蹤，原推送結果仍未確認；紀錄與既有證據保留，不代表成功，也不會重送。';
      await write(ctx, record);
      return view(record);
    });
  }
  return {
    applyRemotePush: (/** @type {RemoteConfirmation} */ input) =>
      applyPush(input, 'push'),
    applyRemoteCreateBranch: (/** @type {RemoteConfirmation} */ input) =>
      applyPush(input, 'create-branch'),
    recoverRemotePush,
    reviewRemotePush,
  };
}
