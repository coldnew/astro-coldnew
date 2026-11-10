import { execFile, spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { ContentError } from './content-errors.mjs';
import { createWorkspaceGit } from './workspace-git.mjs';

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
  'recoverRemotePush',
  'reviewRemotePush',
]);
const file = fileURLToPath(import.meta.url);
const execute = promisify(execFile);
export async function gitProcessGroupActive(group) {
  if (!Number.isSafeInteger(group) || group <= 1)
    throw new ContentError('無法辨識 Git 工作群組。', 409);
  const { stdout } = await execute(
    'rtk',
    ['proxy', 'ps', '-axo', 'pgid=,stat='],
    { timeout: 5000, maxBuffer: 512 * 1024 }
  );
  const lines = stdout.trim().split('\n');
  if (!stdout.trim())
    throw new ContentError('無法核對 Git 工作程序，未釋放鎖。', 409);
  for (const line of lines) {
    const matched = /^\s*(\d+)\s+(\S+)\s*$/.exec(line);
    if (!matched) throw new ContentError('無法辨識程序狀態，未釋放鎖。', 409);
    if (Number(matched[1]) === group && !/^[ZX]/.test(matched[2])) return true;
  }
  return false;
}

/** One isolated process group owns every mutating Git operation and its children. */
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
      ['proxy', process.execPath, '--import', 'tsx', file],
      { detached: true, stdio: ['pipe', 'pipe', 'pipe'] }
    );
    child.once('error', (error) => reject(error));
    if (!child.pid) {
      reject(new Error('無法啟動 Git 工作程序。'));
      return;
    }
    const parts = [];
    let size = 0,
      problem;
    const deadline = setTimeout(() => {
      problem = new Error('Git 工作超過時限，請重新讀取並核對結果。');
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {}
    }, 130000);
    child.stdout.on('data', (chunk) => {
      size += chunk.length;
      if (size > 4 * 1024 * 1024) {
        problem = new Error('Git 工作回應超過上限，請重新讀取狀態。');
        try {
          process.kill(-child.pid, 'SIGKILL');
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
    const value = await git[request.action](...request.args);
    process.stdout.write(JSON.stringify({ ok: true, value }));
  } catch (error) {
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
