// @ts-check
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { register } from 'tsx/esm/api';

/** @returns {import('vite').Plugin} */
export function cmsDevServer() {
  /** @type {(() => Promise<void>) | undefined} */
  let dispose;
  return {
    name: 'cms-dev-server',
    apply: 'serve',
    async configureServer(server) {
      // Astro closes its config module runner after loading the configuration.
      // Request-time imports (SQLite, finance, MDX) need a live Node runtime.
      // Pin the repo's tsconfig (react-jsx): tsx otherwise looks it up from
      // the working directory and falls back to React.createElement.
      const runtime = register({
        namespace: `workspace-${randomUUID()}`,
        tsconfig: fileURLToPath(new URL('../tsconfig.json', import.meta.url)),
      });
      const [{ createWorkspaceApi }, { renderWorkspacePreview }] =
        await Promise.all([
          runtime.import('./workspace/workspace-api.mjs', import.meta.url),
          runtime.import('./workspace/workspace-preview.tsx', import.meta.url),
        ]);
      const workspaces = new WeakSet();
      server.ws.on('cms:workspace', (_data, client) => {
        const socket = client.socket;
        if (workspaces.has(socket)) return;
        workspaces.add(socket);
        const send = socket.send.bind(socket);
        socket.send = (
          /** @type {unknown} */ data,
          /** @type {any[]} */ ...args
        ) => {
          if (typeof data === 'string') {
            try {
              if (JSON.parse(data).type === 'full-reload') return;
            } catch {
              /* non-JSON websocket payload */
            }
          }
          return send(data, ...args);
        };
      });
      const api = createWorkspaceApi({
        deploy: true,
        htmlProvider: () => server.transformIndexHtml('/cms', api.html()),
        renderPreview: (/** @type {any} */ page, /** @type {any} */ context) =>
          renderWorkspacePreview(page, context, {
            css: ['/src/styles/global.css'],
            script: '/notes/preview.ts',
          }),
      });
      server.middlewares.use(api.handle);
      dispose = async () => {
        api.closeEvents();
        await api.close();
        await runtime.unregister();
      };
    },
    closeBundle: () => dispose?.(),
  };
}
