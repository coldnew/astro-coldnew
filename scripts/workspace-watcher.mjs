import { createHash } from 'node:crypto';
import { watch } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const hash = (raw) => createHash('sha256').update(raw).digest('hex');
const CHAT = /^chats\/([a-f0-9-]{36})\.mdx$/;

/**
 * What a changed file means to the app, or null when it does not matter.
 * Dot files cover the stores' temp files, path index, move journal and bins.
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
 */
export function createWorkspaceWatcher(
  root,
  {
    pages = 'pages',
    delay = 150,
    watchImpl = watch,
    onError = console.error,
  } = {}
) {
  const listeners = new Set();
  const pending = new Map();
  let watcher;
  let timer;

  async function flush() {
    timer = undefined;
    const changes = [...pending.values()];
    pending.clear();
    const batch = await Promise.all(
      changes.map(async (change) => {
        if (change.type !== 'page') return change;
        try {
          const raw = await readFile(
            path.join(root, pages, change.path),
            'utf8'
          );
          return { ...change, revision: hash(raw) };
        } catch (error) {
          if (error.code === 'ENOENT') return { ...change, revision: null };
          throw error;
        }
      })
    ).catch((error) => {
      onError(error);
      return [];
    });
    if (batch.length) for (const listener of listeners) listener(batch);
  }
  function record(_event, name) {
    if (!name) return;
    const change = classifyChange(String(name), pages);
    if (!change) return;
    pending.set(JSON.stringify(change), change);
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), delay);
  }
  function start() {
    try {
      watcher = watchImpl(root, { recursive: true }, record);
      watcher.on?.('error', onError);
    } catch (error) {
      // Live updates are a convenience; the app still works without them.
      onError(error);
    }
  }
  function stop() {
    watcher?.close();
    watcher = undefined;
    clearTimeout(timer);
    timer = undefined;
    pending.clear();
  }
  return {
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
