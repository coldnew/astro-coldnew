// @ts-check
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ContentError } from './content-store.mjs';
import { atomicJson } from './publication-store.mjs';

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
  /** @returns {Promise<Workspace[]>} */
  async function list() {
    try {
      const data = JSON.parse(await readFile(file, 'utf8'));
      if (data.version !== 1 || !Array.isArray(data.workspaces))
        throw new ContentError('Invalid workspace registry');
      return data.workspaces;
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT')
        throw error;
      return structuredClone(defaults);
    }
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
      const workspaces = await list();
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
        version: 1,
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
      const workspaces = await list();
      const index = workspaces.findIndex((item) => item.id === id);
      if (index === -1) throw new ContentError('Workspace not found', 404);
      const current = workspaces[index];
      const patch = typeof updater === 'function' ? updater(current) : updater;
      const updated = {
        ...current,
        ...patch,
      };
      const next = [...workspaces];
      next[index] = updated;
      await atomicJson(file, {
        version: 1,
        workspaces: next,
      });
      return updated;
    });
    writes = operation.catch(() => {});
    return operation;
  }
  return { list, require: requireWorkspace, create, update };
}
