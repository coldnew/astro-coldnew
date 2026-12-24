// @ts-check
import { createHash } from 'node:crypto';
import { watch } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const hash = (/** @type {string} */ raw) =>
  createHash('sha256').update(raw).digest('hex');
const CHAT = /^chats\/([a-f0-9-]{36})\.mdx$/;

/**
 * A changed file as subscribers see it; page changes carry the file's
 * revision, or null when the file is gone.
 *
 * @typedef {{ type: 'workspaces' }
 *   | { type: 'chat', id: string }
 *   | { type: 'page', path: string, revision?: string | null }} WatcherChange
 */

/**
 * What a changed file means to the app, or null when it does not matter.
 * Dot files cover the stores' temp files, path index, move journal and bins.
 *
 * @param {string} relative
 * @param {string} [pages]
 * @returns {WatcherChange | null}
 */
export function classifyChange(relative, pages = 'pages') {
  const rel = relative.split(path.sep).join('/');
  if (rel.split('/').some((part) => part.startsWith('.'))) return null;
  if (rel.endsWith('.tmp')) return null;
  if (rel === 'workspaces.json') return { type: 'workspaces' };
  const chat = CHAT.exec(rel);
  if (chat) return { type: 'chat', id: chat[1] };
  if (rel.startsWith(`${pages}/`) && /\.mdx?$/.test(rel))
    return { type: 'page', path: rel.slice(pages.length + 1) };
  return null;
}

/**
 * Watches the workspace folder (pages, chats, workspace list) so edits from
 * Git, other editors or another tab reach open windows. Page changes carry
 * the file's revision (null when gone) so a window can ignore its own saves.
 * The file system watch only runs while someone is subscribed.
 *
 * @param {string} root
 * @param {{
 *   pages?: string,
 *   delay?: number,
 *   watchImpl?: typeof watch,
 *   onError?: (error: unknown) => void,
 *   readBatch?: <T>(operation: () => Promise<T>) => Promise<T>,
 * }} [options]
 */
export function createWorkspaceWatcher(
  root,
  {
    pages = 'pages',
    delay = 150,
    watchImpl = watch,
    onError = console.error,
    readBatch = (operation) => operation(),
  } = {}
) {
  /** @type {Set<(changes: WatcherChange[]) => void>} */
  const listeners = new Set();
  /** @type {Map<string, WatcherChange>} */
  const pending = new Map();
  /** @type {import('node:fs').FSWatcher | undefined} */
  let watcher;
  /** @type {NodeJS.Timeout | undefined} */
  let timer;
  let flushing = false;
  let generation = 0;
  const schedule = (wait = delay) => {
    if (!listeners.size || !pending.size) return;
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), wait);
  };

  async function flush() {
    timer = undefined;
    if (flushing || !listeners.size) {
      schedule();
      return;
    }
    flushing = true;
    const version = generation;
    const entries = [...pending.entries()];
    const forget = () => {
      for (const [key, change] of entries)
        if (pending.get(key) === change) pending.delete(key);
    };
    let retry = delay;
    try {
      const batch = await readBatch(() =>
        Promise.all(
          entries.map(async ([, change]) => {
            if (change.type !== 'page') return change;
            try {
              const raw = await readFile(
                path.join(root, pages, change.path),
                'utf8'
              );
              return { ...change, revision: hash(raw) };
            } catch (error) {
              if (
                /** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT'
              )
                return { ...change, revision: null };
              throw error;
            }
          })
        )
      );
      if (version !== generation || !listeners.size) return;
      forget();
      if (batch.length) for (const listener of listeners) listener(batch);
    } catch (error) {
      if (version !== generation) return;
      if (
        /^WORKSPACE_(?:BUSY|TRANSITION_)/.test(
          /** @type {{ code?: string } | undefined} */ (error)?.code ?? ''
        )
      ) {
        retry = Math.max(delay, 100);
      } else {
        forget();
        onError(error);
      }
    } finally {
      flushing = false;
      schedule(retry);
    }
  }
  /**
   * @param {string} _event
   * @param {string | Buffer | null} name
   */
  function record(_event, name) {
    if (!name || !listeners.size) return;
    const change = classifyChange(String(name), pages);
    if (!change) return;
    pending.set(JSON.stringify(change), change);
    schedule();
  }
  function start() {
    try {
      const version = generation;
      watcher = watchImpl(root, { recursive: true }, (event, name) => {
        if (version === generation) record(event, name);
      });
      watcher.on?.('error', onError);
    } catch (error) {
      // Live updates are a convenience; the app still works without them.
      onError(error);
    }
  }
  function stop() {
    generation++;
    watcher?.close();
    watcher = undefined;
    clearTimeout(timer);
    timer = undefined;
    pending.clear();
  }
  return {
    /** @param {(changes: WatcherChange[]) => void} listener */
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) start();
      return () => {
        listeners.delete(listener);
        if (!listeners.size) stop();
      };
    },
    close() {
      listeners.clear();
      stop();
    },
  };
}
