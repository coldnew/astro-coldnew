import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';

export async function startStaticPreview({ root = path.resolve('dist') } = {}) {
  root = path.resolve(root);
  const mime = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'text/javascript',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.wasm': 'application/wasm',
  };
  const server = createServer(async (req, res) => {
    try {
      let file = path.resolve(
        root,
        `.${decodeURIComponent(new URL(req.url, 'http://localhost').pathname)}`
      );
      if (file !== root && !file.startsWith(`${root}${path.sep}`)) {
        res.writeHead(403).end();
        return;
      }
      if ((await stat(file)).isDirectory())
        file = path.join(file, 'index.html');
      res.setHeader(
        'Content-Type',
        mime[path.extname(file)] || 'application/octet-stream'
      );
      res.end(await readFile(file));
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    // A browser still holding a keep-alive connection would otherwise keep
    // close() waiting forever, so drop every open connection first.
    close: () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  };
}
