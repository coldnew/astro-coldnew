// @ts-check
import { readdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ContentError } from '../content/content-errors.mjs';
import { atomicJson } from '../publish/publication-store.mjs';
import {
  createWorkspaceBackup,
  verifyWorkspaceBackup,
} from './workspace-backup.mjs';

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
const NAME = /^notes-\d{4}-\d\d-\d\d-\d{6}$/;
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
 * Complete backups in `destination`, newest first. Only folders this tool
 * names and that hold a parseable backup.json count.
 * @param {string} destination
 * @returns {Promise<BackupEntry[]>}
 */
export async function listBackups(destination) {
  const names = await readdir(destination).catch(() => []);
  /** @type {BackupEntry[]} */
  const entries = [];
  for (const name of names.filter((item) => NAME.test(item))) {
    try {
      const manifest = JSON.parse(
        await readFile(path.join(destination, name, 'backup.json'), 'utf8')
      );
      entries.push({
        name,
        createdAt: manifest.createdAt,
        files: manifest.files.length,
        bytes: manifest.files.reduce(
          (/** @type {number} */ sum, /** @type {{ size: number }} */ file) =>
            sum + file.size,
          0
        ),
      });
    } catch {
      // No backup.json: not a finished backup.
    }
  }
  return entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * The notes server backs the workspace up on the schedule in
 * backup-settings.json, into a new dated folder, and keeps the newest `keep`.
 * @param {{
 *   workspace: string,
 *   publications: string,
 *   onError?: (message: string) => void,
 *   now?: () => Date,
 * }} options
 */
export function createBackupService({
  workspace,
  publications,
  onError,
  now = () => new Date(),
}) {
  const settingsFile = path.join(workspace, 'backup-settings.json');
  /** @type {Promise<unknown> | undefined} */
  let running;
  /** @type {{ at: string, ok: boolean, message: string } | undefined} */
  let last;
  /** @type {NodeJS.Timeout | undefined} */
  let timer;

  const settings = async () =>
    normalizeBackupSettings(
      JSON.parse(await readFile(settingsFile, 'utf8').catch(() => '{}'))
    );

  const run = async () => {
    const { destination, keep } = await settings();
    // The folder must already exist (Synology Drive): never create a stray
    // folder where a sync folder was expected.
    if (!(await readdir(destination).catch(() => null)))
      throw new ContentError(`找不到備份資料夾：${destination}`, 409);
    let lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
      const directory = path.join(destination, backupName(now()));
      // Never reuse (or later remove) a folder that is already there.
      if (await readdir(directory).catch(() => null)) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        continue;
      }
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
          name: path.basename(directory),
          removed: old.length,
        };
      } catch (cause) {
        lastError = cause;
        // An unfinished copy from this attempt is not a backup.
        await rm(directory, { recursive: true, force: true });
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
    const destinationFound = Boolean(
      await readdir(current.destination).catch(() => null)
    );
    return {
      settings: current,
      frequencies: Object.keys(BACKUP_FREQUENCIES),
      keepOptions: BACKUP_KEEP,
      destinationFound,
      backups: await listBackups(current.destination),
      running: Boolean(running),
      last,
    };
  };

  /** Due when the newest complete backup is older than the period. */
  const due = async () => {
    const current = await settings();
    const period = BACKUP_FREQUENCIES[current.frequency];
    if (!period || running) return false;
    const [newest] = await listBackups(current.destination);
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
        void due()
          .then((yes) => (yes ? runNow() : undefined))
          .catch(() => {});
      }, 10 * 60_000);
      timer.unref();
    },
    stop: () => clearInterval(timer),
  };
}
