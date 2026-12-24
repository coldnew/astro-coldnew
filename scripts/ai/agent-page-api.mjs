// @ts-check
/** @import { ContentStore, NotePayload, PageSummary, StoredPage } from '../content/note-types' */
import { ContentError } from '../content/content-errors.mjs';

/**
 * The Agent's page port. It talks to the notes service through its HTTP API;
 * the service alone owns page files and version checkpoints.
 *
 * @param {{ origin: () => Promise<string>, token: string, fetchImpl?: typeof fetch }} options
 */
export function createAgentPageApi({ origin, token, fetchImpl = fetch }) {
  /**
   * @param {string} route
   * @param {unknown} [body]
   */
  const request = async (route, body) => {
    const base = await origin();
    const response = await fetchImpl(new URL(route, base), {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(30_000),
    });
    const result = await response.json();
    if (!response.ok)
      throw new ContentError(
        typeof result?.error === 'string' ? result.error : '筆記 API 操作失敗',
        response.status
      );
    return result;
  };
  /** @type {Pick<ContentStore, 'list' | 'read'> & { saveWithCheckpoint: (payload: NotePayload) => Promise<{ post: StoredPage, before: string | null }> }} */
  const pages = {
    async list() {
      const result = await request('/api/workspace/pages');
      return /** @type {PageSummary[]} */ (result.posts);
    },
    async read(path) {
      const query = new URLSearchParams({ path: String(path) });
      const result = await request(`/api/workspace/page?${query}`);
      return /** @type {StoredPage} */ (result.post);
    },
    async saveWithCheckpoint(payload) {
      // A lost response leaves the outcome unknown: resend the same request,
      // whose requestId the server replays, never a new edit.
      const result = await request('/api/workspace/agent/save', payload).catch(
        (error) => {
          if (error instanceof ContentError) throw error;
          return request('/api/workspace/agent/save', payload);
        }
      );
      return {
        post: /** @type {StoredPage} */ (result.post),
        before: /** @type {string | null} */ (result.before ?? null),
      };
    },
  };
  return pages;
}
