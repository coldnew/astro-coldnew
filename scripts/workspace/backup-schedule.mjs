// @ts-check
import { execFile } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { ContentError } from '../content/content-errors.mjs';
import { atomicJson } from '../publish/publication-store.mjs';
import {
  createWorkspaceBackup,
  verifyWorkspaceBackup,
} from './workspace-backup.mjs';

const execFileAsync = promisify(execFile);
const SELF = fileURLToPath(import.meta.url);
/** Synology File Provider can block `readdir` forever; keep that off the server pool. */
const BACKUP_FS_TIMEOUT_MS = 8_000;
/** Copy + verify of the workspace; a hung NAS is killed instead of left running. */
const BACKUP_JOB_TIMEOUT_MS = 30 * 60_000;
const JOB_FLAG = '--scheduled-job';
const LIST_SCRIPT = `
const fs = require('fs');
const path = require('path');
const dest = process.argv[1];
const NAME = /^notes-\\d{4}-\\d\\d-\\d\\d-\\d{6}$/;
let names;
try { names = fs.readdirSync(dest); }
catch { process.stdout.write(JSON.stringify({ found: false, entries: [] })); process.exit(0); }
const entries = [];
for (const name of names) {
  if (!NAME.test(name)) continue;
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(dest, name, 'backup.json'), 'utf8'));
    entries.push({
      name,
      createdAt: manifest.createdAt,
      files: manifest.files.length,
      bytes: manifest.files.reduce((sum, file) => sum + file.size, 0),
    });
  } catch {}
}
entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
process.stdout.write(JSON.stringify({ found: true, entries }));
`;

/** @typedef {'off' | '6h' | 'daily' | 'weekly'} BackupFrequency */
/** @typedef {{ frequency: BackupFrequency, keep: number, destination: string }} BackupSettings */
/** @typedef {{ name: string, createdAt: string, files: number, bytes: number }} BackupEntry */

export const BACKUP_FREQUENCIES = /** @type {const} */ ({
  off: 0,
  '6h': 6 * 3600_000,
  daily: 24 * 3600_000,
  weekly: 7 * 24 * 3600_000,
});
export const BACKUP_KEEP = [3, 7, 14, 30];
export const DEFAULT_BACKUP_DESTINATION = path.join(
  os.homedir(),
  'SynologyDrive',
  '私人',
  'notes-backups'
);
/** @type {BackupSettings} */
const DEFAULTS = {
  frequency: 'daily',
  keep: 7,
  destination: DEFAULT_BACKUP_DESTINATION,
};

/** Local time, so the folder names read like the clock on this Mac. */
export function backupName(date = new Date()) {
  const p = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `notes-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
}

/** @param {unknown} value @returns {BackupSettings} */
export function normalizeBackupSettings(value) {
  const input = /** @type {Partial<BackupSettings>} */ (
    value && typeof value === 'object' ? value : {}
  );
  return {
    frequency:
      typeof input.frequency === 'string' &&
      Object.hasOwn(BACKUP_FREQUENCIES, input.frequency)
        ? input.frequency
        : DEFAULTS.frequency,
    keep: BACKUP_KEEP.includes(/** @type {number} */ (input.keep))
      ? /** @type {number} */ (input.keep)
      : DEFAULTS.keep,
    destination:
      typeof input.destination === 'string' &&
      path.isAbsolute(input.destination)
        ? input.destination
        : DEFAULTS.destination,
  };
}

/**
 * Read the backup folder in a child process. A hung NAS then cannot occupy
 * the notes server's libuv workers, which would stall login and every page.
 * @param {string} destination
 * @param {number} [timeoutMs]
 * @returns {Promise<{ found: boolean, entries: BackupEntry[] }>}
 */
export async function probeBackupDestination(
  destination,
  timeoutMs = BACKUP_FS_TIMEOUT_MS
) {
  try {
    const { stdout } = await execFileAsync(
      process.execPath,
      ['-e', LIST_SCRIPT, destination],
      {
        timeout: timeoutMs,
        maxBuffer: 2_000_000,
        killSignal: 'SIGKILL',
      }
    );
    const parsed = JSON.parse(String(stdout) || 'null');
    if (!parsed || parsed.found !== true) return { found: false, entries: [] };
    return {
      found: true,
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
    };
  } catch {
    return { found: false, entries: [] };
  }
}

/**
 * Complete backups in `destination`, newest first. Only folders this tool
 * names and that hold a parseable backup.json count.
 * @param {string} destination
 * @returns {Promise<BackupEntry[]>}
 */
export async function listBackups(destination) {
  return (await probeBackupDestination(destination)).entries;
}

/**
 * Copy, verify and prune in this process. The notes server never calls this:
 * a hung Synology folder would pin its libuv workers.
 * @param {{
 *   workspace: string,
 *   publications: string,
 *   destination: string,
 *   keep: number,
 *   name: string,
 * }} options
 */
async function runScheduledBackup({
  workspace,
  publications,
  destination,
  keep,
  name,
}) {
  const directory = path.join(destination, name);
  try {
    const result = await createWorkspaceBackup({
      workspace,
      publications,
      destination: directory,
      serving: true,
    });
    await verifyWorkspaceBackup(directory);
    const old = (await listBackups(destination)).slice(keep);
    for (const entry of old)
      await rm(path.join(destination, entry.name), {
        recursive: true,
        force: true,
      });
    return {
      ...result,
      name,
      removed: old.length,
    };
  } catch (cause) {
    // An unfinished copy from this attempt is not a backup.
    await rm(directory, { recursive: true, force: true }).catch(() => {});
    throw cause;
  }
}

/**
 * Run one backup in a child process so a hung NAS cannot stall login.
 * @param {{
 *   workspace: string,
 *   publications: string,
 *   destination: string,
 *   keep: number,
 *   name: string,
 *   timeoutMs: number,
 * }} options
 */
async function runBackupJob(options) {
  try {
    const { stdout } = await execFileAsync(
      process.execPath,
      [
        SELF,
        JOB_FLAG,
        options.workspace,
        options.publications,
        options.destination,
        String(options.keep),
        options.name,
      ],
      {
        timeout: options.timeoutMs,
        maxBuffer: 2_000_000,
        killSignal: 'SIGKILL',
      }
    );
    return JSON.parse(String(stdout));
  } catch (cause) {
    const err =
      /** @type {{ killed?: boolean, signal?: string, stdout?: string }} */ (
        cause
      );
    if (err.killed || err.signal === 'SIGKILL')
      throw new ContentError('備份位置沒有回應', 504);
    const parsed = (() => {
      try {
        return JSON.parse(String(err.stdout || ''));
      } catch {
        return null;
      }
    })();
    throw new Error(
      parsed?.message ||
        (cause instanceof Error ? cause.message : String(cause))
    );
  }
}

/**
 * The notes server backs the workspace up on the schedule in
 * backup-settings.json, into a new dated folder, and keeps the newest `keep`.
 * @param {{
 *   workspace: string,
 *   publications: string,
 *   onError?: (message: string) => void,
 *   now?: () => Date,
 *   fsTimeoutMs?: number,
 *   jobTimeoutMs?: number,
 * }} options
 */
export function createBackupService({
  workspace,
  publications,
  onError,
  now = () => new Date(),
  fsTimeoutMs = BACKUP_FS_TIMEOUT_MS,
  jobTimeoutMs = BACKUP_JOB_TIMEOUT_MS,
}) {
  const settingsFile = path.join(workspace, 'backup-settings.json');
  /** @type {Promise<unknown> | undefined} */
  let running;
  /** @type {{ at: string, ok: boolean, message: string } | undefined} */
  let last;
  /** @type {NodeJS.Timeout | undefined} */
  let timer;
  let checking = false;
  const probe = (/** @type {string} */ destination) =>
    probeBackupDestination(destination, fsTimeoutMs);

  const settings = async () =>
    normalizeBackupSettings(
      JSON.parse(await readFile(settingsFile, 'utf8').catch(() => '{}'))
    );

  const run = async () => {
    const { destination, keep } = await settings();
    // The folder must already exist (Synology Drive): never create a stray
    // folder where a sync folder was expected.
    if (!(await probe(destination)).found)
      throw new ContentError(`找不到備份資料夾：${destination}`, 409);
    let lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
      const name = backupName(now());
      const directory = path.join(destination, name);
      // Never reuse (or later remove) a folder that is already there.
      if ((await probe(directory)).found) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        continue;
      }
      try {
        return await runBackupJob({
          workspace,
          publications,
          destination,
          keep,
          name,
          timeoutMs: jobTimeoutMs,
        });
      } catch (cause) {
        lastError = cause;
        // A note was saved mid-copy: try again in a moment.
        if (!String(/** @type {Error} */ (cause)?.message).includes('變更'))
          break;
        await new Promise((resolve) => setTimeout(resolve, 30_000));
      }
    }
    throw lastError;
  };

  const runNow = () => {
    running ??= run()
      .then((result) => {
        last = {
          at: now().toISOString(),
          ok: true,
          message: `${result.name}：${result.files} 個檔案`,
        };
        return result;
      })
      .catch((cause) => {
        const message = cause instanceof Error ? cause.message : String(cause);
        last = { at: now().toISOString(), ok: false, message };
        onError?.(`備份失敗：${message}`);
        throw cause;
      })
      .finally(() => {
        running = undefined;
      });
    return running;
  };

  const status = async () => {
    const current = await settings();
    const listed = await probe(current.destination);
    return {
      settings: current,
      frequencies: Object.keys(BACKUP_FREQUENCIES),
      keepOptions: BACKUP_KEEP,
      destinationFound: listed.found,
      backups: listed.entries,
      running: Boolean(running),
      last,
    };
  };

  /** Due when the newest complete backup is older than the period. */
  const due = async () => {
    const current = await settings();
    const period = BACKUP_FREQUENCIES[current.frequency];
    if (!period || running) return false;
    const listed = await probe(current.destination);
    // A missing or hung folder is not "no backups yet": skip this round.
    if (!listed.found) return false;
    const [newest] = listed.entries;
    return !newest || now().getTime() - Date.parse(newest.createdAt) >= period;
  };

  return {
    status,
    runNow,
    due,
    /** @param {unknown} value */
    save: async (value) => {
      const next = normalizeBackupSettings({
        ...(await settings()),
        ...(value && typeof value === 'object' ? value : {}),
      });
      await atomicJson(settingsFile, next);
      return next;
    },
    /** Checks every 10 minutes; the first check waits 10 minutes too. */
    start: () => {
      timer = setInterval(() => {
        if (checking) return;
        checking = true;
        void due()
          .then((yes) => (yes ? runNow() : undefined))
          .catch(() => {})
          .finally(() => {
            checking = false;
          });
      }, 10 * 60_000);
      timer.unref();
    },
    stop: () => clearInterval(timer),
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href &&
  process.argv[2] === JOB_FLAG
) {
  const [, , , workspace, publications, destination, keep, name] = process.argv;
  runScheduledBackup({
    workspace,
    publications,
    destination,
    keep: Number(keep),
    name,
  })
    .then((result) => {
      process.stdout.write(JSON.stringify(result));
    })
    .catch((cause) => {
      process.stdout.write(
        JSON.stringify({
          message: cause instanceof Error ? cause.message : String(cause),
        })
      );
      process.exitCode = 1;
    });
}
