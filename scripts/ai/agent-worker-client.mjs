// @ts-check
/**
 * Notes-side stand-ins for the repo, browser and diagram tools when they run
 * in the agent worker. The agent loop calls them exactly like the local
 * tools; each call is one authenticated request, and a worker that is down
 * is reported as an error instead of silently falling back to local tools.
 */
import { ContentError } from '../content/content-errors.mjs';
import { MERMAID_HINT } from '../content/diagram-tools.mjs';
import { REPO_TOOLS } from '../repo-access.mjs';

const REQUEST_TIMEOUT_MS = 180_000;

/**
 * @param {{
 *   origin: string,
 *   token: string,
 *   settings: () => Promise<{ repoRemote?: boolean }>,
 *   diagramStore: { put: (record: any) => Promise<string> },
 *   fetchImpl?: typeof fetch,
 * }} options
 */
export function createWorkerTools({
  origin,
  token,
  settings,
  diagramStore,
  fetchImpl = fetch,
}) {
  const base = new URL(origin);
  if (!['http:', 'https:'].includes(base.protocol))
    throw new Error('AGENT_WORKER_URL must be an HTTP(S) URL');

  /**
   * @param {string} route
   * @param {unknown} [body]
   * @param {AbortSignal} [signal]
   */
  async function request(route, body, signal) {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    let response;
    try {
      response = await fetchImpl(new URL(route, base), {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new ContentError(
        `工具 worker 無法連線，未執行：${error instanceof Error ? error.message : String(error)}`,
        503
      );
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok)
      throw new ContentError(
        `工具 worker 回報錯誤：${typeof data?.error === 'string' ? data.error : response.status}`,
        response.status >= 500 ? 502 : response.status
      );
    return data;
  }

  /**
   * One tool call; the worker keeps per-answer state under the turn id.
   *
   * @param {string} name
   * @param {Record<string, any>} args
   * @param {Record<string, any>} context
   */
  async function run(name, args, context) {
    const current = await settings();
    const data = await request(
      '/v1/run',
      {
        turnId: context.turnId,
        name,
        args,
        input: {
          activePageId: context.activePageId ?? '',
          requireDiagramPage: context.requireDiagramPage === true,
          refreshRepos: context.refreshRepos === true,
          repoRemote: current.repoRemote !== false,
        },
      },
      context.signal
    );
    for (const event of data.events ?? []) context.emit?.(event);
    const state = data.state ?? {};
    if (state.diagramPhase !== undefined)
      context.diagramPhase = state.diagramPhase;
    if (state.diagramAttempts !== undefined)
      context.diagramAttempts = state.diagramAttempts;
    if (data.rendered && state.diagram) {
      // Pending diagrams live with the notes service until inserted.
      const id = await diagramStore.put(data.rendered);
      context.diagram = { ...state.diagram, id };
    }
    context.usedWorker = true;
    return data.result;
  }

  return {
    repoTools: {
      definitions: REPO_TOOLS,
      run,
      /** @param {Record<string, any>} context */
      async cleanup(context) {
        if (!context.usedWorker) return;
        await request('/v1/finish', { turnId: context.turnId });
      },
    },
    browserTools: { run },
    diagramTools: {
      /** @param {Record<string, any>} [context] */
      async prepare(context) {
        try {
          const data = await request('/v1/prepare', {
            turnId: context?.turnId ?? 'prepare',
          });
          if (context) context.usedWorker = true;
          return {
            tools: data.tools ?? [],
            hint: String(data.hint ?? ''),
            archify: data.archify ?? { found: false },
          };
        } catch {
          // Without the worker there is no archify: Mermaid only.
          return { tools: [], hint: MERMAID_HINT, archify: { found: false } };
        }
      },
      run,
      async archify() {
        return request('/v1/archify');
      },
    },
    repoCache: {
      info: () => request('/v1/repo-cache'),
      clear: () => request('/v1/repo-cache/clear', {}),
    },
  };
}
