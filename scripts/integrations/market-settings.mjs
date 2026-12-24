// @ts-check
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ContentError } from '../content/content-store.mjs';

/**
 * Server-wide market data settings: the Tiingo key and whether closes
 * sync daily. Kept in `market-settings.json` beside server-settings.json,
 * owner-only (0600) and left out of workspace backups; the key is never
 * sent back to the browser.
 *
 * @typedef {{ schemaVersion: 1, tiingoApiKey: string, autoSync: boolean }} MarketSettings
 */
const FILE = 'market-settings.json';
/** @type {MarketSettings} */
const DEFAULTS = { schemaVersion: 1, tiingoApiKey: '', autoSync: true };

/** @param {string} root the workspace directory */
export function createMarketSettings(root) {
  const file = path.join(root, FILE);
  /** @type {Promise<unknown>} */
  let queue = Promise.resolve();
  /** @returns {Promise<MarketSettings>} */
  async function read() {
    let raw;
    try {
      raw = await readFile(file, 'utf8');
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
        return { ...DEFAULTS };
      throw error;
    }
    let saved;
    try {
      saved = JSON.parse(raw);
    } catch {
      throw new ContentError('行情設定檔 JSON 損毀，請保留原檔並修復', 409);
    }
    if (
      !saved ||
      saved.schemaVersion !== 1 ||
      typeof saved.tiingoApiKey !== 'string' ||
      saved.tiingoApiKey.length > 200 ||
      typeof saved.autoSync !== 'boolean'
    )
      throw new ContentError('行情設定檔格式無效，請檢查原檔', 409);
    return {
      schemaVersion: 1,
      tiingoApiKey: saved.tiingoApiKey,
      autoSync: saved.autoSync,
    };
  }
  /** The key in use: these settings first, then the environment. */
  async function tiingoKey() {
    return (await read()).tiingoApiKey || process.env.TIINGO_API_KEY || '';
  }
  /** What the settings page may see: never the key itself. */
  async function publicSettings() {
    const value = await read();
    return {
      autoSync: value.autoSync,
      tiingoKey: value.tiingoApiKey
        ? 'settings'
        : process.env.TIINGO_API_KEY
          ? 'environment'
          : 'none',
    };
  }
  /**
   * @param {Record<string, unknown>} payload `tiingoApiKey` (blank keeps
   *   the saved one), `clearTiingoKey`, `autoSync`
   */
  function save(payload) {
    const operation = queue.then(async () => {
      const current = await read();
      const typed =
        typeof payload.tiingoApiKey === 'string'
          ? payload.tiingoApiKey.trim()
          : '';
      if (typed && !/^[A-Za-z0-9_-]{8,200}$/.test(typed))
        throw new ContentError('Tiingo 金鑰格式無效');
      if (
        payload.autoSync !== undefined &&
        typeof payload.autoSync !== 'boolean'
      )
        throw new ContentError('自動同步設定無效');
      /** @type {MarketSettings} */
      const value = {
        schemaVersion: 1,
        tiingoApiKey:
          payload.clearTiingoKey === true ? '' : typed || current.tiingoApiKey,
        autoSync:
          typeof payload.autoSync === 'boolean'
            ? payload.autoSync
            : current.autoSync,
      };
      await mkdir(root, { recursive: true });
      const temp = `${file}.${randomUUID()}.tmp`;
      try {
        await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, {
          flag: 'wx',
          mode: 0o600,
        });
        await rename(temp, file);
      } finally {
        await rm(temp, { force: true });
      }
    });
    queue = operation.catch(() => {});
    return operation.then(publicSettings);
  }
  return { read, tiingoKey, publicSettings, save };
}
