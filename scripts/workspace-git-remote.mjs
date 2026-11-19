// @ts-check
/**
 * Runs git in `cwd`. With `allowMissing`, exit code 1 without stderr
 * resolves to null instead of failing.
 *
 * @typedef {{
 *   (cwd: string, args: string[], allowMissing: true, options?: Record<string, unknown>): Promise<string | null>,
 *   (cwd: string, args: string[], allowMissing?: false, options?: Record<string, unknown>): Promise<string>,
 * }} GitCommand
 */

/**
 * Inspect local tracking refs only. Opening the panel never contacts a remote.
 *
 * @param {{ command: GitCommand }} options
 */
export function createWorkspaceGitRemoteStatus({ command }) {
  /** @param {{ root: string }} ctx */
  return async function remoteStatus(ctx) {
    const branch = (
      await command(ctx.root, ['symbolic-ref', '--quiet', 'HEAD'], true)
    )?.trim();
    const base = {
      scope: 'repository',
      observation: 'local-tracking',
      upstream: null,
      remote: null,
      ahead: null,
      behind: null,
    };
    if (!branch) return { ...base, state: 'detached' };
    const read = () =>
      command(ctx.root, [
        'for-each-ref',
        '--format=%(refname)%00%(objectname)%00%(upstream)%00%(upstream:short)%00%(upstream:remotename)',
        '--',
        branch,
      ]);
    const snapshot = await read();
    if (!snapshot.trim()) return { ...base, state: 'unborn' };
    const [ref, head, upstream, label, remote] = snapshot.trimEnd().split('\0');
    if (ref !== branch || !/^[a-f0-9]{40,64}$/.test(head))
      throw new Error('無法核對目前 Git 分支，請重新讀取。');
    let result;
    let observedTracking;
    if (!upstream) result = { ...base, state: 'unconfigured' };
    else {
      const tracked = (
        await command(
          ctx.root,
          ['rev-parse', '--verify', '--quiet', `${upstream}^{commit}`],
          true
        )
      )?.trim();
      observedTracking = tracked;
      const target = { ...base, upstream: label, remote };
      if (!tracked) result = { ...target, state: 'missing' };
      else {
        if (!/^[a-f0-9]{40,64}$/.test(tracked))
          throw new Error('無法核對上游版本，請重新讀取。');
        const counts = (
          await command(ctx.root, [
            'rev-list',
            '--left-right',
            '--count',
            `${head}...${tracked}`,
            '--',
          ])
        ).trim();
        if (!/^\d+\s+\d+$/.test(counts))
          throw new Error('無法核對 Git 版本數量，請重新讀取。');
        const [ahead, behind] = counts.split(/\s+/).map(Number);
        result = {
          ...target,
          ahead,
          behind,
          state:
            ahead && behind
              ? 'diverged'
              : ahead
                ? 'ahead'
                : behind
                  ? 'behind'
                  : 'current',
        };
      }
    }
    // Do not combine counts from one branch with a concurrently changed HEAD.
    if (
      (await read()) !== snapshot ||
      (
        await command(ctx.root, ['symbolic-ref', '--quiet', 'HEAD'], true)
      )?.trim() !== branch
    )
      throw new Error('Git 分支剛剛變更，請重新讀取狀態。');
    if (
      upstream &&
      (
        await command(
          ctx.root,
          ['rev-parse', '--verify', '--quiet', `${upstream}^{commit}`],
          true
        )
      )?.trim() !== observedTracking
    )
      throw new Error('Git 上游記錄剛剛變更，請重新讀取狀態。');
    return result;
  };
}
