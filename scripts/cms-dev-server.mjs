import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createContentStore } from './content-store.mjs';
import { checkPublication } from './publication-check.mjs';

const BLOG_DIR = path.resolve(process.cwd(), 'src/content/blog');
const SUPPORTED_EXTENSIONS = new Set(['.md', '.mdx']);
const SUPPORTED_IMAGE_TYPES = new Map([
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['image/gif', '.gif'],
  ['image/webp', '.webp'],
  ['image/avif', '.avif'],
  ['image/svg+xml', '.svg'],
]);
const SUPPORTED_IMAGE_EXTENSIONS = new Set(SUPPORTED_IMAGE_TYPES.values());
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function sendHtml(res, status, html) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(html);
}

function sendNotFound(res) {
  sendJson(res, 404, { error: 'Not found' });
}

function getCmsHtml() {
  return `<!doctype html>
<html lang="zh-TW">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>CMS - coldnew's blog</title>
    <script type="module">
      import RefreshRuntime from '/@react-refresh';
      RefreshRuntime.injectIntoGlobalHook(window);
      window.$RefreshReg$ = () => {};
      window.$RefreshSig$ = () => (type) => type;
      window.__vite_plugin_react_preamble_installed__ = true;
    </script>
  </head>
  <body class="cms-page">
    <div id="cms-root">
      <div class="cms-loading">
        <strong>Loading CMS...</strong>
      </div>
    </div>
    <script type="module" src="/src/components/cms/client.tsx"></script>
  </body>
</html>`;
}

function getRequestBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 18 * 1024 * 1024) {
        reject(new Error('Request too large'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function normalizePostPath(value) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error('Missing post path');
  }

  const decoded = decodeURIComponent(value);
  if (path.isAbsolute(decoded) || decoded.includes('\0')) {
    throw new Error('Invalid post path');
  }

  const normalized = path.normalize(decoded);
  if (
    normalized.startsWith('..') ||
    normalized.includes(`${path.sep}..${path.sep}`)
  ) {
    throw new Error('Invalid post path');
  }

  const ext = path.extname(normalized);
  if (!SUPPORTED_EXTENSIONS.has(ext)) {
    throw new Error('Post path must end with .md or .mdx');
  }

  return normalized;
}

function resolvePostPath(value) {
  const relativePath = normalizePostPath(value);
  const fullPath = path.resolve(BLOG_DIR, relativePath);

  if (!fullPath.startsWith(`${BLOG_DIR}${path.sep}`)) {
    throw new Error('Post path escapes blog content directory');
  }

  return { relativePath, fullPath };
}

function slugifyFileName(value) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function sanitizeAssetFileName(value, fallbackExt) {
  const parsed = path.parse(value || '');
  const base =
    slugifyFileName(parsed.name || 'image')
      .replace(/\.+/g, '-')
      .slice(0, 80) || 'image';
  const ext = parsed.ext.toLowerCase() || fallbackExt;
  return `${base}${ext}`;
}

function normalizeAssetUrlPart(value) {
  return value.split(path.sep).join('/');
}

const store = createContentStore(BLOG_DIR);
const walkPosts = () => store.list();
const readPost = (value) => store.read(value);
const savePost = (payload) => store.save(payload);

async function fileExists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

async function getUniqueAssetPath(directory, fileName) {
  const parsed = path.parse(fileName);
  let candidate = fileName;
  let index = 2;

  while (await fileExists(path.join(directory, candidate))) {
    candidate = `${parsed.name}-${index}${parsed.ext}`;
    index += 1;
  }

  return candidate;
}

function getAssetLocation(payload) {
  const rawPostPath =
    typeof payload.postPath === 'string' && payload.postPath.length > 0
      ? payload.postPath
      : `${slugifyFileName(payload.slug || payload.title || 'untitled')}.mdx`;
  const { relativePath } = resolvePostPath(rawPostPath);
  const ext = path.extname(relativePath);
  const postDir = path.dirname(relativePath);
  const postBase = path.basename(relativePath, ext);

  if (postBase === 'index') {
    return {
      assetDir: path.resolve(BLOG_DIR, postDir),
      markdownPrefix: postDir === '.' ? '' : '',
    };
  }

  return {
    assetDir: path.resolve(BLOG_DIR, postDir, postBase),
    markdownPrefix:
      postDir === '.'
        ? `${normalizeAssetUrlPart(postBase)}/`
        : `${normalizeAssetUrlPart(postBase)}/`,
  };
}

async function uploadImage(payload) {
  const mimeType = typeof payload.mimeType === 'string' ? payload.mimeType : '';
  const fileExt = path.extname(String(payload.fileName ?? '')).toLowerCase();
  const fallbackExt =
    SUPPORTED_IMAGE_TYPES.get(mimeType) ||
    (SUPPORTED_IMAGE_EXTENSIONS.has(fileExt) ? fileExt : '');
  if (!fallbackExt) {
    throw new Error('Only image uploads are supported');
  }

  const base64 = typeof payload.data === 'string' ? payload.data : '';
  const buffer = Buffer.from(base64, 'base64');
  if (buffer.byteLength === 0) {
    throw new Error('Missing upload data');
  }
  if (buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error('Image is larger than 12MB');
  }

  const { assetDir, markdownPrefix } = getAssetLocation(payload);
  if (!assetDir.startsWith(`${BLOG_DIR}${path.sep}`)) {
    throw new Error('Upload path escapes blog content directory');
  }

  await mkdir(assetDir, { recursive: true });
  const cleanName = sanitizeAssetFileName(payload.fileName, fallbackExt);
  const fileName = await getUniqueAssetPath(assetDir, cleanName);
  const fullPath = path.join(assetDir, fileName);
  await writeFile(fullPath, buffer);

  return {
    fileName,
    url: `${markdownPrefix}${fileName}`,
    path: path.relative(BLOG_DIR, fullPath).split(path.sep).join('/'),
  };
}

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
      server.middlewares.use(async (req, res, next) => {
        if (!req.url) {
          next();
          return;
        }

        const url = new URL(req.url, 'http://localhost');
        if (url.pathname.startsWith('/api/cms/') && req.method !== 'GET') {
          const origin = req.headers.origin;
          if (
            origin &&
            origin !== `http://${req.headers.host}` &&
            origin !== `https://${req.headers.host}`
          ) {
            sendJson(res, 403, {
              error: 'Cross-origin writes are not allowed',
            });
            return;
          }
        }

        try {
          if (
            (url.pathname === '/cms' || url.pathname === '/cms/') &&
            req.method === 'GET'
          ) {
            const html = await server.transformIndexHtml('/cms', getCmsHtml());
            sendHtml(res, 200, html);
            return;
          }

          if (
            url.pathname === '/api/cms/publication-check' &&
            req.method === 'GET'
          ) {
            sendJson(res, 200, await checkPublication());
            return;
          }

          if (url.pathname === '/api/cms/posts' && req.method === 'GET') {
            sendJson(res, 200, { posts: await walkPosts() });
            return;
          }

          if (url.pathname === '/api/cms/post' && req.method === 'GET') {
            const postPath = url.searchParams.get('path');
            if (!postPath) {
              sendJson(res, 400, { error: 'Missing path query parameter' });
              return;
            }
            sendJson(res, 200, { post: await readPost(postPath) });
            return;
          }

          if (url.pathname === '/api/cms/post' && req.method === 'POST') {
            const body = await getRequestBody(req);
            const payload = body ? JSON.parse(body) : {};
            sendJson(res, 200, { post: await savePost(payload) });
            // Content watchers update public previews without reloading the workspace.
            return;
          }

          if (
            ['/api/cms/trash', '/api/cms/restore'].includes(url.pathname) &&
            req.method === 'POST'
          ) {
            const payload = JSON.parse(await getRequestBody(req));
            const post = url.pathname.endsWith('/restore')
              ? await store.restore(payload)
              : await store.trash(payload);
            sendJson(res, 200, { post });
            return;
          }

          if (url.pathname === '/api/cms/move' && req.method === 'POST') {
            const payload = JSON.parse(await getRequestBody(req));
            sendJson(res, 200, { post: await store.move(payload) });
            return;
          }

          if (url.pathname === '/api/cms/upload' && req.method === 'POST') {
            const body = await getRequestBody(req);
            const payload = body ? JSON.parse(body) : {};
            sendJson(res, 200, { image: await uploadImage(payload) });
            return;
          }

          if (url.pathname.startsWith('/api/cms/')) {
            sendNotFound(res);
            return;
          }
        } catch (error) {
          sendJson(res, error.status ?? 500, {
            error:
              error instanceof Error ? error.message : 'CMS request failed',
          });
          return;
        }

        next();
      });
    },
  };
}
