import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';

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

function getPreviewUrl(id) {
  return `/blog/${id.toLowerCase()}/`;
}

async function walkPosts(dir = BLOG_DIR, prefix = '') {
  const entries = await readdir(dir, { withFileTypes: true });
  const posts = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;

    const fullPath = path.join(dir, entry.name);
    const relativePath = path.join(prefix, entry.name);

    if (entry.isDirectory()) {
      posts.push(...(await walkPosts(fullPath, relativePath)));
      continue;
    }

    const ext = path.extname(entry.name);
    if (!entry.isFile() || !SUPPORTED_EXTENSIONS.has(ext)) continue;

    const raw = await readFile(fullPath, 'utf8');
    const parsed = matter(raw);
    const fileStat = await stat(fullPath);
    const id = relativePath.slice(0, -ext.length).split(path.sep).join('/');

    posts.push({
      path: relativePath.split(path.sep).join('/'),
      id,
      title: parsed.data.title ?? id,
      description: parsed.data.description ?? '',
      date: parsed.data.date ?? null,
      updatedDate: parsed.data.updatedDate ?? parsed.data.updated ?? null,
      published: parsed.data.published ?? true,
      tags: parsed.data.tags ?? [],
      category: parsed.data.category ?? '',
      modifiedAt: fileStat.mtime.toISOString(),
      previewUrl: getPreviewUrl(id),
    });
  }

  return posts.sort((a, b) =>
    String(b.date ?? '').localeCompare(String(a.date ?? ''))
  );
}

async function readPost(relativePath) {
  const resolved = resolvePostPath(relativePath);
  const raw = await readFile(resolved.fullPath, 'utf8');
  const parsed = matter(raw);
  const ext = path.extname(resolved.relativePath);
  const id = resolved.relativePath
    .slice(0, -ext.length)
    .split(path.sep)
    .join('/');

  return {
    path: resolved.relativePath.split(path.sep).join('/'),
    id,
    frontmatter: parsed.data,
    markdown: parsed.content.trimStart(),
    previewUrl: getPreviewUrl(id),
  };
}

function normalizeFrontmatter(value) {
  const data = value && typeof value === 'object' ? { ...value } : {};
  for (const [key, fieldValue] of Object.entries(data)) {
    if (fieldValue === '' || fieldValue == null) {
      delete data[key];
    }
  }
  return data;
}

async function savePost(payload) {
  const markdown = typeof payload.markdown === 'string' ? payload.markdown : '';
  const frontmatter = normalizeFrontmatter(payload.frontmatter);
  const targetPath =
    typeof payload.path === 'string' && payload.path.length > 0
      ? payload.path
      : `${slugifyFileName(frontmatter.title || payload.slug || 'untitled')}.mdx`;

  const resolved = resolvePostPath(targetPath);
  await mkdir(path.dirname(resolved.fullPath), { recursive: true });

  const fileContent = matter.stringify(`${markdown.trimEnd()}\n`, frontmatter);
  await writeFile(resolved.fullPath, fileContent, 'utf8');
  return readPost(resolved.relativePath);
}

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
      server.middlewares.use(async (req, res, next) => {
        if (!req.url) {
          next();
          return;
        }

        const url = new URL(req.url, 'http://localhost');

        try {
          if (
            (url.pathname === '/cms' || url.pathname === '/cms/') &&
            req.method === 'GET'
          ) {
            const html = await server.transformIndexHtml('/cms', getCmsHtml());
            sendHtml(res, 200, html);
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
            server.ws.send({ type: 'full-reload' });
            return;
          }

          if (url.pathname === '/api/cms/upload' && req.method === 'POST') {
            const body = await getRequestBody(req);
            const payload = body ? JSON.parse(body) : {};
            sendJson(res, 200, { image: await uploadImage(payload) });
            server.ws.send({ type: 'full-reload' });
            return;
          }

          if (url.pathname.startsWith('/api/cms/')) {
            sendNotFound(res);
            return;
          }
        } catch (error) {
          sendJson(res, 500, {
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
