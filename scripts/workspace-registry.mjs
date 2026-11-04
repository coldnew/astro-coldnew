import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ContentError } from './content-store.mjs';
import { atomicJson } from './publication-store.mjs';

const defaults = [
  { id: 'personal', name: '個人筆記', publication: null },
  { id: 'blog', name: 'Blog', publication: 'blog' },
];

/** Private, single-user workspace definitions; IDs are independent of titles. */
export function createWorkspaceRegistry(root) {
  const file = path.join(root, 'workspaces.json');
  let writes = Promise.resolve();
  async function list() {
    try {
      const data = JSON.parse(await readFile(file, 'utf8'));
      if (data.version !== 1 || !Array.isArray(data.workspaces))
        throw new ContentError('Invalid workspace registry');
      return data.workspaces;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return structuredClone(defaults);
    }
  }
  async function requireWorkspace(id) {
    const workspace = (await list()).find((item) => item.id === id);
    if (!workspace) throw new ContentError('Workspace not found', 404);
    return workspace;
  }
  function create(name) {
    const operation = writes.then(async () => {
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 80)
        throw new ContentError('Workspace name must contain 1–80 characters');
      const workspaces = await list();
      if (workspaces.some((item) => item.name === name.trim()))
        throw new ContentError('Workspace name already exists', 409);
      const workspace = {
        id: randomUUID(),
        name: name.trim(),
        publication: null,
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
  return { list, require: requireWorkspace, create };
}
