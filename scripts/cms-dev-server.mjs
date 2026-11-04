import { createWorkspaceApi } from './workspace-api.mjs';
import { renderWorkspacePreview } from './workspace-preview.tsx';

export function cmsDevServer() {
  return {
    name: 'cms-dev-server',
    apply: 'serve',
    configureServer(server) {
      const workspaces = new WeakSet();
      server.ws.on('cms:workspace', (_data, client) => {
        const socket = client.socket;
        if (workspaces.has(socket)) return;
        workspaces.add(socket);
        const send = socket.send.bind(socket);
        socket.send = (data, ...args) => {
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
        htmlProvider: () => server.transformIndexHtml('/cms', api.html()),
        renderPreview: (page, context) =>
          renderWorkspacePreview(page, context, {
            css: ['/src/styles/global.css'],
            script: '/notes/preview.ts',
          }),
      });
      server.middlewares.use(api.handle);
    },
  };
}
