// @ts-check
/**
 * The agent worker: runs the AI tools that fetch or execute untrusted
 * material (Git checkouts, the browser, archify) away from the notes
 * service. It holds no notes and no model keys: notes calls it per tool with
 * a bearer token, and it keeps only per-answer temporary state.
 */
import { timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import {
  createDiagramTools,
  DIAGRAM_TOOL_NAMES,
} from '../content/diagram-tools.mjs';
import {
  createRepoCache,
  createRepoTools,
  REPO_TOOLS,
} from '../repo-access.mjs';
import { createBrowserTools } from './browser-observation.mjs';

/** @import { IncomingMessage, ServerResponse } from 'node:http' */

const REPO_TOOL_NAMES = new Set(REPO_TOOLS.map((tool) => tool.function.name));
const BODY_LIMIT = 4 * 1024 * 1024;
const TURN_TTL_MS = 30 * 60 * 1000;

/**
 * @typedef {{
 *   context: Record<string, any>,
 *   repoTools: ReturnType<typeof createRepoTools>,
 *   diagramTools: ReturnType<typeof createDiagramTools>,
 *   settings: { repoRemote?: boolean },
 *   rendered?: { html: string, candidate: unknown, meta: Record<string, unknown> },
 *   touched: number,
 *   busy: number,
 * }} Turn
 */

/**
 * @param {{
 *   token: string,
 *   cacheDir: string,
 *   browserOrigin?: string,
 *   repoFolders?: string[],
 *   archifyPath?: string,
 *   home?: string,
 *   now?: () => number,
 *   allowFileRepos?: boolean,
 *   tools?: { browser?: { run: Function }, detect?: Function, render?: Function },
 * }} options
 */
export function createAgentWorker({
  token,
  cacheDir,
  browserOrigin,
  repoFolders = [],
  archifyPath = '',
  home,
  now = () => Date.now(),
  // Tests clone local fixtures; servers never allow file:// URLs.
  allowFileRepos = false,
  tools = {},
}) {
  if (!token || token.length < 16)
    throw new Error('AGENT_WORKER_TOKEN must be at least 16 characters');
  const repoCache = createRepoCache({
    dir: path.join(cacheDir, 'repo-cache'),
    allowFile: allowFileRepos,
  });
  const browserTools =
    tools.browser ??
    (browserOrigin ? createBrowserTools({ origin: browserOrigin }) : null);
  /** @type {Map<string, Turn>} */
  const turns = new Map();

  /** Worker-side paths; only `repoRemote` comes from the notes settings. */
  const settingsFor = (/** @type {Turn['settings']} */ input) => ({
    repoFolders,
    archifyPath,
    repoRemote: input.repoRemote !== false,
  });

  /** @param {string} id */
  function turn(id) {
    let found = turns.get(id);
    if (!found) {
      /** @type {Turn} */
      const created = {
        context: { turnId: id },
        settings: {},
        touched: now(),
        busy: 0,
        // Replaced right below; typed as non-null for the closures.
        repoTools: /** @type {any} */ (null),
        diagramTools: /** @type {any} */ (null),
      };
      created.repoTools = createRepoTools({
        settings: async () => settingsFor(created.settings),
        cache: repoCache,
        ...(home ? { home } : {}),
      });
      created.diagramTools = createDiagramTools({
        settings: async () => settingsFor(created.settings),
        // A rendered diagram goes back to notes, which stores it.
        store: {
          put: async (/** @type {any} */ record) => {
            created.rendered = record;
            return 'pending';
          },
        },
        repoTools: created.repoTools,
        ...(home ? { home } : {}),
        ...(tools.detect ? { detect: /** @type {any} */ (tools.detect) } : {}),
        ...(tools.render ? { render: /** @type {any} */ (tools.render) } : {}),
      });
      turns.set(id, created);
      found = created;
    }
    found.touched = now();
    return found;
  }

  /** @param {string} id */
  async function finish(id) {
    const found = turns.get(id);
    if (!found) return;
    turns.delete(id);
    await found.repoTools.cleanup(found.context).catch(() => {});
  }

  /** Answers that stopped calling are cleaned up after a while. */
  async function sweep() {
    const cutoff = now() - TURN_TTL_MS;
    for (const [id, item] of turns)
      if (item.touched < cutoff && !item.busy) await finish(id);
  }
  const sweeper = setInterval(() => void sweep(), 60_000);
  sweeper.unref?.();

  /**
   * @param {Record<string, any>} body
   * @param {AbortSignal} signal
   */
  async function run(body, signal) {
    const name = String(body.name ?? '');
    const family = REPO_TOOL_NAMES.has(name)
      ? 'repo'
      : name === 'inspect_site'
        ? 'browser'
        : DIAGRAM_TOOL_NAMES.has(name)
          ? 'diagram'
          : '';
    if (!family)
      return { status: 400, body: { error: `worker 不提供 ${name}` } };
    if (family === 'browser' && !browserTools)
      return { status: 200, body: { result: { error: '未設定網站檢視' } } };
    const current = turn(String(body.turnId));
    const input = body.input ?? {};
    current.settings = { repoRemote: input.repoRemote !== false };
    const context = current.context;
    // Inputs owned by the notes side of the answer.
    context.activePageId = String(input.activePageId ?? '');
    context.requireDiagramPage = input.requireDiagramPage === true;
    context.refreshRepos = input.refreshRepos === true;
    /** @type {Record<string, unknown>[]} */
    const events = [];
    context.emit = (/** @type {Record<string, unknown>} */ event) =>
      events.push(event);
    context.signal = signal;
    current.rendered = undefined;
    current.busy++;
    try {
      const args = body.args && typeof body.args === 'object' ? body.args : {};
      const result =
        family === 'repo'
          ? await current.repoTools.run(name, args, context)
          : family === 'browser'
            ? await /** @type {{ run: Function }} */ (browserTools).run(
                name,
                args,
                context
              )
            : await current.diagramTools.run(name, args, context);
      return {
        status: 200,
        body: {
          result,
          events,
          state: {
            diagramPhase: context.diagramPhase,
            diagramAttempts: context.diagramAttempts,
            ...(context.diagram ? { diagram: context.diagram } : {}),
          },
          ...(current.rendered ? { rendered: current.rendered } : {}),
        },
      };
    } finally {
      current.busy--;
      context.emit = undefined;
      context.signal = undefined;
      current.touched = now();
    }
  }

  /** @param {IncomingMessage} req */
  function authorized(req) {
    const expected = Buffer.from(`Bearer ${token}`);
    const actual = Buffer.from(String(req.headers.authorization ?? ''));
    return (
      expected.length === actual.length && timingSafeEqual(expected, actual)
    );
  }

  /**
   * @param {IncomingMessage} req
   * @param {ServerResponse} res
   */
  async function handle(req, res) {
    const url = new URL(req.url ?? '/', 'http://worker');
    /** @param {number} status @param {unknown} data */
    const send = (status, data) => {
      if (res.writableEnded) return;
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify(data));
    };
    if (req.method === 'GET' && url.pathname === '/health')
      return send(200, { ok: true });
    if (!authorized(req)) return send(403, { error: 'worker 認證失敗' });
    const controller = new AbortController();
    // The notes side cancelled (stop, timeout): stop the tool too.
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });
    try {
      const body = req.method === 'POST' ? await readJson(req) : {};
      if (req.method === 'POST' && url.pathname === '/v1/run') {
        const out = await run(body, controller.signal);
        return send(out.status, out.body);
      }
      if (req.method === 'POST' && url.pathname === '/v1/prepare') {
        const id = String(body.turnId);
        const current = turn(id);
        const prepared = await current.diagramTools.prepare();
        current.context.archify = prepared.archify;
        if (id === 'prepare') turns.delete(id);
        return send(200, {
          tools: prepared.tools,
          hint: prepared.hint,
          archify: { found: Boolean(prepared.archify?.found) },
        });
      }
      if (req.method === 'POST' && url.pathname === '/v1/finish') {
        await finish(String(body.turnId));
        return send(200, { ok: true });
      }
      if (req.method === 'GET' && url.pathname === '/v1/archify') {
        const found = await turn('status').diagramTools.archify();
        turns.delete('status');
        return send(
          200,
          found.found
            ? { found: true, version: found.version, source: 'worker' }
            : { found: false }
        );
      }
      if (req.method === 'GET' && url.pathname === '/v1/repo-cache')
        return send(200, await repoCache.info());
      if (req.method === 'POST' && url.pathname === '/v1/repo-cache/clear')
        return send(200, await repoCache.clear());
      return send(404, { error: 'not found' });
    } catch (error) {
      if (controller.signal.aborted) return;
      const status = /** @type {{ status?: number }} */ (error)?.status;
      send(typeof status === 'number' && status < 500 ? status : 500, {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return {
    handle,
    /** For tests and shutdown. */
    async close() {
      clearInterval(sweeper);
      await Promise.all([...turns.keys()].map(finish));
    },
    turns,
  };
}

/**
 * @param {IncomingMessage} req
 * @returns {Promise<Record<string, any>>}
 */
async function readJson(req) {
  let size = 0;
  /** @type {Buffer[]} */
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > BODY_LIMIT)
      throw Object.assign(new Error('請求內容過大'), { status: 413 });
    chunks.push(chunk);
  }
  if (!size) return {};
  const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Object.assign(new Error('需要 JSON 物件'), { status: 400 });
  return value;
}
