// @ts-check
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  mergePreferences,
  normalizePreferences,
} from '../../src/lib/note-preferences.ts';
import { ContentError } from '../content/content-store.mjs';
import { atomicJson } from '../publish/publication-store.mjs';

const defaults = [
  { id: 'personal', name: '個人筆記', publication: null },
  { id: 'blog', name: 'Blog', publication: 'blog' },
];

/**
 * @typedef {{
 *   id: string,
 *   name: string,
 *   publication: string | null,
 *   home?: WorkspaceHome,
 *   defaultTemplates?: unknown,
 *   features?: unknown[],
 *   [key: string]: unknown,
 * }} Workspace
 * @typedef {{ mode?: string, pageId?: string, pinned?: string[] }} WorkspaceHome
 * @typedef {{ id?: string, home?: WorkspaceHome, defaultTemplates?: unknown, features?: unknown[] }} WorkspaceOptions
 */

/**
 * Private, single-user workspace definitions; IDs are independent of titles.
 *
 * @param {string} root
 */
export function createWorkspaceRegistry(root) {
  const file = path.join(root, 'workspaces.json');
  /** @type {Promise<unknown>} */
  let writes = Promise.resolve();
  /**
   * The whole file: workspaces and the shared preferences, which every
   * write keeps.
   * @returns {Promise<{ version: 1, workspaces: Workspace[], preferences?: unknown }>}
   */
  async function readData() {
    try {
      const data = JSON.parse(await readFile(file, 'utf8'));
      if (data.version !== 1 || !Array.isArray(data.workspaces))
        throw new ContentError('Invalid workspace registry');
      return data;
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT')
        throw error;
      return { version: 1, workspaces: structuredClone(defaults) };
    }
  }
  /** @returns {Promise<Workspace[]>} */
  async function list() {
    return (await readData()).workspaces;
  }
  /** Preferences shared by every browser of this notes server. */
  async function preferences() {
    return normalizePreferences((await readData()).preferences);
  }
  /** @param {Record<string, unknown>} patch */
  function savePreferences(patch) {
    const operation = writes.then(async () => {
      const data = await readData();
      let next;
      try {
        next = mergePreferences(normalizePreferences(data.preferences), patch);
      } catch (error) {
        throw new ContentError(
          error instanceof Error ? error.message : String(error)
        );
      }
      await atomicJson(file, { ...data, preferences: next });
      return next;
    });
    writes = operation.catch(() => {});
    return operation;
  }
  /** @param {unknown} id */
  async function requireWorkspace(id) {
    const workspace = (await list()).find((item) => item.id === id);
    if (!workspace) throw new ContentError('Workspace not found', 404);
    return workspace;
  }
  /**
   * @param {unknown} name
   * @param {WorkspaceOptions} [options]
   */
  function create(name, options = {}) {
    const operation = writes.then(async () => {
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 80)
        throw new ContentError('Workspace name must contain 1–80 characters');
      const data = await readData();
      const workspaces = data.workspaces;
      if (workspaces.some((item) => item.name === name.trim()))
        throw new ContentError('Workspace name already exists', 409);
      const workspace = {
        id: options.id || randomUUID(),
        name: name.trim(),
        publication: null,
        ...(options.home ? { home: options.home } : {}),
        ...(options.defaultTemplates
          ? { defaultTemplates: options.defaultTemplates }
          : {}),
        ...(options.features?.length ? { features: options.features } : {}),
      };
      await atomicJson(file, {
        ...data,
        workspaces: [...workspaces, workspace],
      });
      return workspace;
    });
    writes = operation.catch(() => {});
    return operation;
  }
  /**
   * @param {unknown} id
   * @param {Partial<Workspace> | ((current: Workspace) => Partial<Workspace>)} updater
   */
  function update(id, updater) {
    const operation = writes.then(async () => {
      const data = await readData();
      const workspaces = data.workspaces;
      const index = workspaces.findIndex((item) => item.id === id);
      if (index === -1) throw new ContentError('Workspace not found', 404);
      const current = workspaces[index];
      const patch = typeof updater === 'function' ? updater(current) : updater;
      if (
        typeof patch.name === 'string' &&
        workspaces.some((item) => item.id !== id && item.name === patch.name)
      )
        throw new ContentError('Workspace name already exists', 409);
      /** @type {Workspace} */
      const updated = { ...current, ...patch };
      // `undefined` clears an override (back to the shared preferences).
      for (const key of Object.keys(updated))
        if (updated[key] === undefined) delete updated[key];
      const next = [...workspaces];
      next[index] = updated;
      await atomicJson(file, {
        ...data,
        workspaces: next,
      });
      return updated;
    });
    writes = operation.catch(() => {});
    return operation;
  }
  return {
    list,
    require: requireWorkspace,
    create,
    update,
    preferences,
    savePreferences,
  };
}
