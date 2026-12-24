// @ts-check
import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * A workspace's own AI settings: another model, and instructions added
 * after the server's system prompt (never instead of it). AI routes find
 * the request's workspace and run inside `withAiProfile`, so the AI
 * service, the chat agent and every tool call below it use the profile
 * without passing it along.
 *
 * @typedef {{ model?: string, instructions?: string }} AiProfile
 */

/** @type {AsyncLocalStorage<AiProfile | null>} */
const storage = new AsyncLocalStorage();

export const AI_PROFILE_LIMITS = { model: 200, instructions: 4000 };

/**
 * @template T
 * @param {AiProfile | null | undefined} profile
 * @param {() => T} run
 * @returns {T}
 */
export function withAiProfile(profile, run) {
  return storage.run(profile ?? null, run);
}

/** @returns {AiProfile | null} */
export function currentAiProfile() {
  return storage.getStore() ?? null;
}

/**
 * A stored or requested profile with only non-empty, bounded fields;
 * null when nothing is left. Throws on a wrong type or length.
 *
 * @param {unknown} value
 * @returns {AiProfile | null}
 */
export function parseAiProfile(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid AI settings');
  /** @type {AiProfile} */
  const profile = {};
  for (const [key, limit] of Object.entries(AI_PROFILE_LIMITS)) {
    const field = /** @type {Record<string, unknown>} */ (value)[key];
    if (field === undefined || field === null) continue;
    if (typeof field !== 'string') throw new Error(`Invalid AI ${key}`);
    const text = field.trim();
    if (text.length > limit) throw new Error(`AI ${key} is too long`);
    if (text) profile[/** @type {keyof AiProfile} */ (key)] = text;
  }
  for (const key of Object.keys(value))
    if (!(key in AI_PROFILE_LIMITS)) throw new Error(`Unknown AI field ${key}`);
  return Object.keys(profile).length ? profile : null;
}

/**
 * Server settings as one workspace sees them.
 *
 * @template {{ model: string, systemPrompt: string }} S
 * @param {S} settings
 * @param {AiProfile | null} profile
 * @returns {S}
 */
export function applyAiProfile(settings, profile) {
  if (!profile) return settings;
  return {
    ...settings,
    model: profile.model || settings.model,
    systemPrompt: profile.instructions
      ? `${settings.systemPrompt}\n\n此工作區的指示：\n${profile.instructions}`
      : settings.systemPrompt,
  };
}

/**
 * The workspace a request is about: given directly, or the workspace of
 * the page it names (by id or path).
 *
 * @param {{ list(): Promise<{ id: string, ai?: unknown }[]> }} workspaces
 * @param {{ list(): Promise<{ id: string, path: string, workspaceId: string }[]> }} store
 * @param {{ workspaceId?: unknown, pageId?: unknown, path?: unknown }} request
 * @returns {Promise<AiProfile | null>}
 */
export async function requestAiProfile(workspaces, store, request) {
  let id =
    typeof request.workspaceId === 'string' && request.workspaceId
      ? request.workspaceId
      : '';
  if (
    !id &&
    ((typeof request.pageId === 'string' && request.pageId) ||
      (typeof request.path === 'string' && request.path))
  ) {
    const page = (await store.list()).find(
      (item) => item.id === request.pageId || item.path === request.path
    );
    id = page?.workspaceId ?? '';
  }
  if (!id) return null;
  const workspace = (await workspaces.list()).find((item) => item.id === id);
  try {
    return parseAiProfile(workspace?.ai);
  } catch {
    // A hand-edited, invalid profile falls back to the server settings.
    return null;
  }
}
