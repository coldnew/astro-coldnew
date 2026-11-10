import { expect, test } from 'vitest';
import { createWorkspaceGitRemoteStatus } from './workspace-git-remote.mjs';

test.each([
  'branch',
  'head',
  'upstream',
])('rejects a %s change while collecting the comparison', async (changed) => {
  const head = 'a'.repeat(40);
  let refs = 0;
  let branches = 0;
  let tracking = 0;
  const read = createWorkspaceGitRemoteStatus({
    command: async (_: string, args: string[]) => {
      if (args[0] === 'symbolic-ref')
        return ++branches > 1 && changed === 'branch'
          ? 'refs/heads/other\n'
          : 'refs/heads/main\n';
      if (args[0] === 'for-each-ref') {
        const id = ++refs > 1 && changed === 'head' ? 'b'.repeat(40) : head;
        return `refs/heads/main\0${id}\0refs/remotes/origin/main\0origin/main\0origin\n`;
      }
      if (args[0] === 'rev-parse')
        return ++tracking > 1 && changed === 'upstream' ? 'c'.repeat(40) : head;
      if (args[0] === 'rev-list') return '0\t0\n';
      throw new Error(`Unexpected command ${args[0]}`);
    },
  });
  await expect(read({ root: '/synthetic' })).rejects.toThrow(/剛剛變更/);
});
