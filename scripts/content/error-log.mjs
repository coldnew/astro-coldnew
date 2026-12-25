// @ts-check
import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';

/**
 * @typedef {{
 *   time: string,
 *   source: 'server' | 'client',
 *   message: string,
 *   status?: number,
 *   method?: string,
 *   path?: string,
 *   stack?: string,
 *   page?: string,
 *   agent?: string,
 * }} ErrorEntry
 */

const clip = (/** @type {unknown} */ value, /** @type {number} */ max) =>
  typeof value === 'string' && value ? value.slice(0, max) : undefined;

/**
 * Failures kept as JSON lines in `file` (outside the versioned workspace),
 * newest `max` kept; the file is rewritten once it holds twice that many.
 *
 * @param {string} file
 * @param {{ max?: number }} [options]
 */
export function createErrorLog(file, { max = 500 } = {}) {
  /** @type {ErrorEntry[]} */
  let entries = [];
  try {
    entries = readFileSync(file, 'utf8')
      .split('\n')
      .filter(Boolean)
      .flatMap((line) => {
        try {
          return [JSON.parse(line)];
        } catch {
          return [];
        }
      });
  } catch {}
  let lines = entries.length;
  entries = entries.slice(-max);
  return {
    /** @param {Omit<ErrorEntry, 'time'> & { time?: string }} raw */
    add(raw) {
      const entry = /** @type {ErrorEntry} */ (
        Object.fromEntries(
          Object.entries({
            time: raw.time ?? new Date().toISOString(),
            source: raw.source === 'client' ? 'client' : 'server',
            message: clip(raw.message, 2000) ?? '(no message)',
            status: Number.isInteger(raw.status) ? raw.status : undefined,
            method: clip(raw.method, 10),
            path: clip(raw.path, 500),
            stack: clip(raw.stack, 4000),
            page: clip(raw.page, 500),
            agent: clip(raw.agent, 300),
          }).filter(([, value]) => value !== undefined)
        )
      );
      entries.push(entry);
      if (entries.length > max) entries.shift();
      try {
        mkdirSync(path.dirname(file), { recursive: true });
        if (++lines > max * 2) {
          writeFileSync(
            file,
            entries.map((item) => `${JSON.stringify(item)}\n`).join('')
          );
          lines = entries.length;
        } else appendFileSync(file, `${JSON.stringify(entry)}\n`);
      } catch {}
      return entry;
    },
    /** Newest first. */
    list: () => [...entries].reverse(),
    clear() {
      entries = [];
      lines = 0;
      try {
        writeFileSync(file, '');
      } catch {}
    },
  };
}
