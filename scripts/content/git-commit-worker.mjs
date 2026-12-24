// @ts-check
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorkspaceGit } from '../workspace/workspace-git.mjs';
import { ContentError } from './content-errors.mjs';

export { processGroupActive as gitProcessGroupActive } from '../process-group.mjs';

const ACTIONS = new Set([
  'status',
  'diff',
  'history',
  'commitDiff',
  'pagePath',
  'noteVersion',
  'pendingCommits',
  'prepareCommit',
  'applyCommit',
  'recoverCommit',
  'dismissCommit',
  'prepareRemote',
  'checkRemotePlan',
  'cancelRemotePlan',
  'remotePlans',
  'applyRemoteFetch',
  'recoverRemoteFetch',
  'applyRemotePush',
  'applyRemoteCreateBranch',
  'applyRemotePull',
  'recoverRemotePull',
  'prepareRemoteSetup',
  'applyRemoteSetup',
  'prepareRemoteUpstream',
  'applyRemoteUpstream',
  'prepareRemoteCleanup',
  'applyRemoteCleanup',
  'recoverRemotePush',
  'reviewRemotePush',
]);
const file = fileURLToPath(import.meta.url);

/**
 * One isolated process group owns every mutating Git operation and its children.
 *
 * @param {{ workspace: string, publications: string, action: string, args: unknown[], gitTimeoutMs?: number }} request
 * @returns {Promise<any>} what the workspace Git method returned, as JSON
 */
export function runGitCommitWorker({
  workspace,
  publications,
  action,
  args,
  gitTimeoutMs,
}) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'rtk',
      // Plain Node: the worker is all .mjs, and tsx adds ~150 ms per Git operation.
      ['proxy', process.execPath, file],
      { detached: true, stdio: ['pipe', 'pipe', 'pipe'] }
    );
    child.once('error', (error) => reject(error));
    if (!child.pid) {
      reject(new Error('無法啟動 Git 工作程序。'));
      return;
    }
    /** @type {Buffer[]} */
    const parts = [];
    let size = 0,
      /** @type {Error | undefined} */
      problem;
    const deadline = setTimeout(() => {
      problem = new Error('Git 工作超過時限，請重新讀取並核對結果。');
      try {
        // Checked above: the child started with a pid.
        process.kill(-(/** @type {number} */ (child.pid)), 'SIGKILL');
      } catch {}
    }, 130000);
    child.stdout.on('data', (chunk) => {
      size += chunk.length;
      if (size > 4 * 1024 * 1024) {
        problem = new Error('Git 工作回應超過上限，請重新讀取狀態。');
        try {
          // Checked above: the child started with a pid.
          process.kill(-(/** @type {number} */ (child.pid)), 'SIGKILL');
        } catch {}
      } else parts.push(chunk);
    });
    child.stderr.on('data', () => {});
    child.stdin.on('error', () => {});
    child.once('error', (error) => {
      problem = error;
    });
    child.once('close', () => {
      clearTimeout(deadline);
      if (problem) {
        reject(problem);
        return;
      }
      try {
        const result = JSON.parse(Buffer.concat(parts).toString('utf8'));
        if (result.ok) resolve(result.value);
        else {
          const error = new ContentError(result.message, result.status ?? 409);
          error.code = result.code;
          error.status = result.status ?? 409;
          reject(error);
        }
      } catch (cause) {
        reject(
          Object.assign(
            new ContentError(
              'Git 工作程序已停止，但結果尚未確認；請重新讀取 Git 狀態，不要盲目重送。',
              409
            ),
            { code: 'WORKSPACE_GIT_COMMIT_UNCONFIRMED', status: 409, cause }
          )
        );
      }
    });
    child.stdin.end(
      JSON.stringify({
        workspace,
        publications,
        action,
        args,
        group: child.pid,
        gitTimeoutMs,
      })
    );
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === file) {
  let deadline;
  process.stdout.on('error', () => process.exit(1));
  try {
    let input = '';
    for await (const chunk of process.stdin) {
      input += chunk;
      if (Buffer.byteLength(input) > 128 * 1024)
        throw new Error('Git 要求超過上限。');
    }
    const request = JSON.parse(input);
    if (
      !ACTIONS.has(request.action) ||
      !Array.isArray(request.args) ||
      !Number.isSafeInteger(request.group) ||
      request.group <= 1 ||
      ![process.pid, process.ppid].includes(request.group)
    )
      throw new Error('無效的 Git 工作要求。');
    deadline = setTimeout(() => {
      process.kill(-request.group, 'SIGKILL');
    }, 120000);
    const git = createWorkspaceGit({
      workspace: request.workspace,
      publications: request.publications,
      workerGroup: request.group,
      gitTimeoutMs: request.gitTimeoutMs,
    });
    const value =
      await /** @type {Record<string, (...args: unknown[]) => unknown>} */ (
        /** @type {unknown} */ (git)
      )[request.action](...request.args);
    process.stdout.write(JSON.stringify({ ok: true, value }));
  } catch (/** @type {any} */ error) {
    process.stdout.write(
      JSON.stringify({
        ok: false,
        message: error.message,
        code: error.code,
        status: error.status,
      })
    );
  } finally {
    clearTimeout(deadline);
  }
}
