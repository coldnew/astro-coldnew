import { randomBytes } from 'node:crypto';
import { mkdir, readFile, realpath } from 'node:fs/promises';
import { createServer, type RequestListener } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import type { Socket } from 'node:net';
import path from 'node:path';
import { isAllowedClient, parseAllowList } from './allowed-clients.mjs';
import { createCompression } from './lib/http-compression.mjs';
import { createNotesAuth } from './notes-auth.mjs';
import { notesListenOptions } from './notes-listen.mjs';
import { httpsRedirect, loadNotesTransport } from './notes-transport';
import { observeServerVersion } from './server-version.mjs';
import { createWorkspaceApi } from './workspace/workspace-api.mjs';
import {
  pagesDir,
  publicationDir,
  workspaceDir,
} from './workspace/workspace-paths.mjs';

const transport = await loadNotesTransport();
const { port, host } = notesListenOptions();
const allowList = parseAllowList(process.env.NOTES_ALLOW_FROM);
const root = path.resolve(process.env.NOTES_ASSET_DIR ?? 'dist-notes');
await mkdir(pagesDir(), { recursive: true });
// SRV01: which code this server runs; never stops the server from starting.
const serverVersion = await observeServerVersion({
  repo: process.cwd(),
  file: path.join(workspaceDir(), '.server-version.json'),
}).catch((error) => ({
  commit: null,
  dirty: false,
  startedAt: new Date().toISOString(),
  previous: null,
  changes: [],
  complete: false,
  reason: `無法讀取版本：${error instanceof Error ? error.message : error}`,
  observedAt: null,
}));
const manifest = JSON.parse(
  await readFile(path.join(root, '.vite/manifest.json'), 'utf8')
);
const preview = manifest['notes/preview.ts'];
if (!preview)
  throw new Error('Run npm run notes:build before starting the notes server');
// CSS of the entry and of every chunk it imports: Vite moves styles shared
// with the editor (e.g. diagrams) into a shared chunk.
const previewCss: string[] = [];
let resolveAgentOrigin: (origin: string) => void = () => {};
let rejectAgentOrigin: (error: Error) => void = () => {};
const agentOrigin = new Promise<string>((resolve, reject) => {
  resolveAgentOrigin = resolve;
  rejectAgentOrigin = reject;
});
const agentApiToken = randomBytes(32).toString('base64url');
const collectCss = (key: string, seen = new Set<string>()) => {
  if (seen.has(key) || !manifest[key]) return;
  seen.add(key);
  for (const file of manifest[key].css ?? [])
    if (!previewCss.includes(file)) previewCss.push(file);
  for (const child of manifest[key].imports ?? []) collectCss(child, seen);
};
collectCss('notes/preview.ts');
// SET05: what this server runs with; paths and ports only, never secrets.
const serverSetup = {
  workspace: workspaceDir(),
  publications: publicationDir(),
  settingsFile: path.join(workspaceDir(), 'server-settings.json'),
  listen: `${transport.tls ? 'https' : 'http'}://${host}:${port}`,
  alsoHttp:
    transport.tls && process.env.NOTES_ALSO_HTTP_PORT
      ? `http://${host}:${process.env.NOTES_ALSO_HTTP_PORT}`
      : null,
  allowFrom: allowList.length ? (process.env.NOTES_ALLOW_FROM ?? null) : null,
};
const api = createWorkspaceApi({
  serverVersion: () => ({ ...serverVersion, setup: serverSetup }),
  root: pagesDir(),
  publicationsRoot: publicationDir(),
  serveRoot: true,
  // Containers set NOTES_DEPLOY=0: deploying stays a separate host action.
  deploy: process.env.NOTES_DEPLOY !== '0',
  htmlProvider: () => readFile(path.join(root, 'notes/index.html'), 'utf8'),
  // Loaded on first preview: MDX, React SSR and the blog components cost the
  // server tens of MB it does not need until a page is previewed.
  renderPreview: async (page: any, context: any) =>
    (await import('./workspace/workspace-preview')).renderWorkspacePreview(
      page,
      context,
      {
        css: previewCss.map((file) => `/${file}`),
        script: `/${preview.file}`,
      }
    ),
  browserOrigin:
    process.env.NOTES_BROWSER_ORIGIN ??
    `${transport.tls ? 'https' : 'http'}://127.0.0.1:${port}`,
  agentApiOrigin: () => agentOrigin,
  agentApiToken,
  // Repo checkouts, the browser and archify run in a separate worker.
  ...(process.env.AGENT_WORKER_URL
    ? {
        agentWorker: {
          origin: process.env.AGENT_WORKER_URL,
          token: process.env.AGENT_WORKER_TOKEN ?? '',
        },
      }
    : {}),
  // One line per AI tool run: never arguments, note text or output.
  logAgentTool: (run) => console.info(`[agent-tool] ${JSON.stringify(run)}`),
});
const mime: Record<string, string> = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.html': 'text/html',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
};
// Over the VPN the iPad pays for every byte: compress text responses. Build
// assets under /assets/ are content-hashed, so their compressed form is kept.
const compressResponse = createCompression();
const handler: RequestListener = (req, res) => {
  const requested = new URL(req.url || '/', 'http://localhost').pathname;
  compressResponse(
    req,
    res,
    requested.startsWith('/assets/') ? requested : undefined
  );
  void api.handle(req, res, async () => {
    try {
      const pathname = decodeURIComponent(
        new URL(req.url || '/', 'http://localhost').pathname
      );
      const file = path.resolve(root, `.${pathname}`);
      if (
        !file.startsWith(`${root}${path.sep}`) ||
        (await realpath(file)) !== file
      ) {
        res.writeHead(404).end();
        return;
      }
      res.setHeader(
        'Content-Type',
        mime[path.extname(file)] || 'application/octet-stream'
      );
      if (
        [
          '/notes-sw.js',
          '/notes-shell.json',
          '/notes-offline.html',
          '/build-info.json',
        ].includes(pathname)
      )
        res.setHeader('Cache-Control', 'no-cache');
      if (pathname === '/notes-sw.js')
        res.setHeader('Service-Worker-Allowed', '/');
      res.end(await readFile(file));
    } catch {
      res.writeHead(404).end();
    }
  });
};
// The optional password (設定 → 密碼) guards every client-facing listener;
// the loopback agent listener below keeps its own token.
const auth = createNotesAuth(path.join(workspaceDir(), 'auth.json'));
const signedInHandler: RequestListener = (req, res) =>
  void auth.gate(req, res).then(
    (allowed) => allowed && handler(req, res),
    (error) => {
      console.error('Auth check failed:', error.message);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  );
// Agent page operations traverse the same HTTP API on a loopback-only
// listener, including when the user-facing listener uses TLS.
const agentServer = createServer(handler);
agentServer.on('error', rejectAgentOrigin);
agentServer.listen(0, '127.0.0.1', () => {
  const address = agentServer.address();
  if (address && typeof address !== 'string')
    resolveAgentOrigin(`http://127.0.0.1:${address.port}`);
});
const httpsServer = transport.tls
  ? createHttpsServer(transport.tls, signedInHandler)
  : undefined;
const server = httpsServer ?? createServer(signedInHandler);
// Only this machine and NOTES_ALLOW_FROM (e.g. a private VPN range) may
// connect, whichever interfaces the server listens on.
const restrictClient = (socket: Socket) => {
  if (!isAllowedClient(socket.remoteAddress, allowList)) socket.destroy();
};
server.on('connection', restrictClient);
// Pick up a renewed certificate (scripts/notes-cert.sh) without a restart;
// a failed reload keeps serving the current one.
if (httpsServer)
  setInterval(
    () =>
      loadNotesTransport()
        .then(({ tls }) => tls && httpsServer.setSecureContext(tls))
        .catch((error) => console.error('TLS reload failed:', error.message)),
    12 * 60 * 60 * 1000
  ).unref();
// NOTES_ALSO_HTTP_PORT keeps an existing plain-HTTP address working next to
// HTTPS in this same process: two servers on one workspace contend for its lock.
const alsoHttpPort = transport.tls
  ? process.env.NOTES_ALSO_HTTP_PORT
  : undefined;
const alsoHttpServer = alsoHttpPort ? createServer(signedInHandler) : undefined;
alsoHttpServer?.on('connection', restrictClient);
alsoHttpServer?.listen(Number(alsoHttpPort), host, () =>
  console.log(`Notes HTTP (same workspace): http://${host}:${alsoHttpPort}`)
);
const redirectServer = transport.redirect
  ? createServer(httpsRedirect(transport.redirect.origin))
  : undefined;
redirectServer?.on('connection', restrictClient);
server.listen(port, host, () => {
  console.log(
    `Notes server: ${transport.tls ? 'https' : 'http'}://${host}:${(server.address() as any).port} (workspace: ${pagesDir()}; clients: this machine${allowList.map((entry) => `, ${entry.label}`).join('')})`
  );
  if (transport.redirect)
    redirectServer?.listen(transport.redirect.port, host, () =>
      console.log(
        `Notes HTTP redirect: port ${(redirectServer.address() as any).port} → ${transport.redirect?.origin}`
      )
    );
});
// Daily TWSE closes for watchlists, after the market closes (see autoSync).
if (process.env.NOTES_FINANCE_AUTOSYNC !== '0') {
  const sync = () => void api.finance.autoSync().catch(() => {});
  setTimeout(sync, 5 * 60 * 1000).unref();
  setInterval(sync, 30 * 60 * 1000).unref();
}
// Workspace backups on the schedule chosen in Settings → 備份.
if (process.env.NOTES_BACKUP !== '0') api.backups.start();
// 日記's nightly summary with the private model (Settings → AI → 私人 AI).
if (process.env.NOTES_DIARY_SUMMARY !== '0') api.diaryNight.start();
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => {
    // Event streams never end on their own; close them so the server can.
    api.closeEvents();
    agentServer.close();
    redirectServer?.close();
    alsoHttpServer?.close();
    setTimeout(() => alsoHttpServer?.closeAllConnections(), 2000).unref();
    server.close(() => {
      void api.close().finally(() => process.exit(0));
    });
    // An open tab's request must not keep a stopped server alive (it would
    // overlap a restarted one and hold the workspace lock): after a short
    // grace period the remaining connections are closed.
    setTimeout(() => server.closeAllConnections(), 2000).unref();
  });
