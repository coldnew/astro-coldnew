// @ts-check
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ContentError } from './content/content-errors.mjs';

const execute = promisify(execFile);

export async function currentProcessGroup() {
  const { stdout } = await execute(
    'rtk',
    ['proxy', 'ps', '-o', 'pgid=', '-p', String(process.pid)],
    { timeout: 5000, maxBuffer: 1024 }
  );
  if (!/^\s*\d+\s*$/.test(stdout) || Number(stdout.trim()) <= 1)
    throw new ContentError('無法核對目前工作群組。', 409);
  return Number(stdout.trim());
}

/**
 * Positive evidence about all group members, including a surviving child.
 *
 * @param {number} group
 */
export async function processGroupActive(group) {
  if (!Number.isSafeInteger(group) || group <= 1)
    throw new ContentError('無法辨識工作群組。', 409);
  const { stdout } = await execute(
    'rtk',
    ['proxy', 'ps', '-axo', 'pgid=,stat='],
    { timeout: 5000, maxBuffer: 512 * 1024 }
  );
  if (!stdout.trim())
    throw new ContentError('無法核對工作程序，未釋放鎖。', 409);
  for (const line of stdout.trim().split('\n')) {
    const matched = /^\s*(\d+)\s+(\S+)\s*$/.exec(line);
    if (!matched) throw new ContentError('無法辨識程序狀態，未釋放鎖。', 409);
    if (Number(matched[1]) === group && !/^[ZX]/.test(matched[2])) return true;
  }
  return false;
}
