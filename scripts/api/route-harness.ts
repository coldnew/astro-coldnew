import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer, request as httpRequest } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { onTestFinished } from 'vitest';
import { createWorkspaceApi } from '../workspace/workspace-api.mjs';

// Shared setup for the route characterization tests: a temporary workspace
// served by the real request handler over raw HTTP, so status, headers and
// bytes are observed exactly as a client sees them.

export const JSON_TYPE = 'application/json; charset=utf-8';
/** What the test server answers when the handler calls next(). */
export const PASSED_ON = { status: 418, type: undefined, body: 'next' };
export const NOT_FOUND = {
  status: 404,
  type: JSON_TYPE,
  body: '{"error":"Not found"}',
};

type Options = {
  /** Files under pages/, by relative path. */
  files?: Record<string, string | Buffer>;
  /** Make the workspace a Git repository with one commit of `files`. */
  git?: boolean;
  /** Extra options for createWorkspaceApi. */
  api?: Record<string, unknown>;
};

export type Wire = { status: number; type: string | undefined; body: string };

const execute = promisify(execFile);

export async function startApi({ files = {}, git = false, api = {} }: Options) {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'api-routes-'))
  );
  const cleanups: (() => unknown)[] = [
    () => rm(root, { recursive: true, force: true }),
  ];
  onTestFinished(async () => {
    for (const cleanup of cleanups.reverse()) await cleanup();
  });
  // A Git workspace sits inside its repository, as the real one does.
  const workspace = git ? path.join(root, 'workspace') : root;
  const pages = path.join(workspace, 'pages');
  await mkdir(pages, { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(pages, name)), { recursive: true });
    await writeFile(path.join(pages, name), content);
  }
  const runGit = async (...args: string[]) =>
    (await execute('rtk', ['proxy', 'git', ...args], { cwd: root })).stdout;
  if (git) {
    await runGit('init', '-q', '-b', 'main');
    await runGit('config', 'user.name', 'Fixture');
    await runGit('config', 'user.email', 'fixture@example.invalid');
    await writeFile(
      path.join(root, '.gitignore'),
      '.workspace-writer.sqlite*\n.workspace-transition.json\n'
    );
    await runGit('add', '.');
    await runGit('commit', '-qm', 'Initial');
  }
  const workspaceApi = createWorkspaceApi({
    root: pages,
    publicationsRoot: path.join(root, 'publications'),
    ...api,
  });
  cleanups.push(() => workspaceApi.close());
  const server = createServer((req, res) => {
    void workspaceApi.handle(req, res, () => {
      res.statusCode = PASSED_ON.status;
      res.end(PASSED_ON.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(
    () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      })
  );
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing port');
  const host = `127.0.0.1:${address.port}`;

  /** Raw HTTP: every response header except Date, and the body bytes. */
  const call = (
    method: string,
    route: string,
    body?: string | Buffer,
    headers: Record<string, string> = {}
  ) =>
    new Promise<{
      status: number;
      headers: Record<string, string | string[] | undefined>;
      bytes: Buffer;
      body: string;
    }>((resolve, reject) => {
      const outgoing = httpRequest(
        {
          host: '127.0.0.1',
          port: address.port,
          method,
          path: route,
          // A fresh connection per request: a streamed response answers
          // `Connection: keep-alive`, so a pooled socket could be reused.
          agent: false,
          headers: { Connection: 'close', ...headers },
        },
        (response) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => {
            const { date: _date, ...rest } = response.headers;
            const bytes = Buffer.concat(chunks);
            resolve({
              status: response.statusCode ?? 0,
              headers: rest,
              bytes,
              body: bytes.toString('utf8'),
            });
          });
        }
      );
      outgoing.on('error', reject);
      outgoing.end(body);
    });
  /** Status, content type and body text. */
  const wire = async (...args: Parameters<typeof call>): Promise<Wire> => {
    const { status, headers, body } = await call(...args);
    return { status, type: headers['content-type'] as string, body };
  };
  /** Status and parsed JSON body, with run-specific values replaced. */
  const json = async (...args: Parameters<typeof call>) => {
    const { status, headers, body } = await call(...args);
    if (headers['content-type'] !== JSON_TYPE)
      throw new Error(`Not JSON: ${status} ${headers['content-type']} ${body}`);
    return { status, json: scrub(JSON.parse(body), root) };
  };
  const post = (route: string, payload?: unknown) =>
    json('POST', route, payload === undefined ? undefined : encode(payload));
  const get = (route: string) => json('GET', route);
  /** The parsed JSON body as sent, for values later requests need. */
  const raw = async (method: string, route: string, payload?: unknown) =>
    JSON.parse(
      (
        await call(
          method,
          route,
          payload === undefined ? undefined : encode(payload)
        )
      ).body
    );
  return {
    root,
    workspace,
    pages,
    host,
    api: workspaceApi,
    runGit,
    call,
    wire,
    json,
    post,
    get,
    raw,
  };
}

const encode = (payload: unknown) =>
  typeof payload === 'string' ? payload : JSON.stringify(payload);

/**
 * Replaces values that differ between runs (the temporary directory, hashes,
 * UUIDs and timestamps) so the rest of a body can be compared exactly.
 */
export function scrub(value: unknown, root = ''): unknown {
  if (typeof value === 'string') {
    const text = root ? value.split(root).join('<root>') : value;
    return text
      .replace(
        /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g,
        '<uuid>'
      )
      .replace(/\b[0-9a-f]{64}\b/g, '<sha256>')
      .replace(/\b[0-9a-f]{40}\b/g, '<sha1>')
      .replace(
        /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)/g,
        '<time>'
      );
  }
  // Millisecond timestamps.
  if (typeof value === 'number' && value >= 1e12 && value < 1e13) return '<ms>';
  if (Array.isArray(value)) return value.map((item) => scrub(item, root));
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, scrub(item, root)])
    );
  return value;
}
