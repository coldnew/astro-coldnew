// @ts-check
/**
 * Runs the agent worker. It needs no notes directory: only a temporary
 * cache directory, the token notes uses to call it, and (for inspect_site)
 * the notes origin it may open.
 *
 *   AGENT_WORKER_TOKEN   required, shared with notes (≥ 16 characters)
 *   AGENT_WORKER_HOST    default 0.0.0.0 inside a container, else 127.0.0.1
 *   AGENT_WORKER_PORT    default 4400
 *   AGENT_WORKER_CACHE   default <os tmpdir>/agent-worker
 *   NOTES_BROWSER_ORIGIN origin inspect_site may open (e.g. http://notes:4321)
 *   AGENT_WORKER_REPO_FOLDERS  comma-separated local folders (default none)
 *   ARCHIFY_PATH         archify executable inside the worker (optional)
 */
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createAgentWorker } from './agent-worker.mjs';

const env = process.env;
const worker = createAgentWorker({
  token: env.AGENT_WORKER_TOKEN ?? '',
  cacheDir: env.AGENT_WORKER_CACHE || path.join(os.tmpdir(), 'agent-worker'),
  browserOrigin: env.NOTES_BROWSER_ORIGIN || undefined,
  repoFolders: (env.AGENT_WORKER_REPO_FOLDERS ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
  archifyPath: env.ARCHIFY_PATH ?? '',
});
const inContainer = existsSync('/.dockerenv');
const host = env.AGENT_WORKER_HOST || (inContainer ? '0.0.0.0' : '127.0.0.1');
const port = Number(env.AGENT_WORKER_PORT || 4400);
const server = createServer((req, res) => {
  void worker.handle(req, res);
});
server.listen(port, host, () => {
  console.info(`agent worker listening on http://${host}:${port}`);
});
const stop = () => {
  server.close();
  void worker.close().finally(() => process.exit(0));
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
