// Post-build SEO: social cards for pages without their own image, and a
// sitemap that lists only indexable pages, with lastmod from article dates.
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const SITE = 'https://coldnew.github.io';
const SITE_TITLE = "coldnew's blog";
const SITE_DESCRIPTION = "coldnew's personal blog.";
const WIDTH = 1200;
const HEIGHT = 630;
const FONT =
  "'PingFang TC', 'Noto Sans CJK TC', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif";

const decodeEntities = (value) =>
  value
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
const escapeXml = (value) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// Quoted attribute values may contain `>` (e.g. `irc <-> gitter`).
const tagPattern = (name) =>
  new RegExp(`<${name}\\b(?:[^>"']|"[^"]*"|'[^']*')*>`, 'gi');
const META = tagPattern('meta');
const IMG = tagPattern('img');
const LINK = tagPattern('link');

/**
 * React 19 server rendering emits `<link rel="preload" as="image">` for every
 * eager <img>; @astrojs/react 7 keeps them where 6 removed them. Loading and
 * priority are decided by rewriteImages, so drop the renderer's hints inside
 * <body> and keep any preload authored in <head>.
 */
export function stripRendererImagePreloads(html) {
  const body = html.search(/<body\b/i);
  if (body < 0) return html;
  return (
    html.slice(0, body) +
    html
      .slice(body)
      .replace(LINK, (tag) =>
        attribute(tag, 'rel')?.toLowerCase() === 'preload' &&
        attribute(tag, 'as')?.toLowerCase() === 'image'
          ? ''
          : tag
      )
  );
}

function attribute(tag, name) {
  const match = tag.match(
    new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')
  );
  return match ? decodeEntities(match[1] ?? match[2] ?? match[3]) : undefined;
}

/** Content of `<meta property|name="key">`, attribute order independent. */
export function metaContent(html, key) {
  for (const tag of html.match(META) ?? []) {
    if ((attribute(tag, 'property') ?? attribute(tag, 'name')) === key)
      return attribute(tag, 'content');
  }
  return undefined;
}

/** Pages crawlers should not index: noindex or instant meta refresh. */
export function isIndexable(html) {
  for (const tag of html.match(META) ?? []) {
    if (
      attribute(tag, 'name')?.toLowerCase() === 'robots' &&
      /noindex/i.test(attribute(tag, 'content') ?? '')
    )
      return false;
    if (attribute(tag, 'http-equiv')?.toLowerCase() === 'refresh') return false;
  }
  return true;
}

const DECORATIVE = /avatar|icon|emoji|note-diagram-dark|logo/i;

/** First local article image large enough to stand in as the social card. */
export function contentImageCandidates(html) {
  const main = html.match(/<article\b[\s\S]*<\/article>/i)?.[0] ?? html;
  const candidates = [];
  for (const tag of main.match(IMG) ?? []) {
    const src = attribute(tag, 'src');
    if (!src?.startsWith('/') || src.startsWith('//')) continue;
    if (DECORATIVE.test(attribute(tag, 'class') ?? '')) continue;
    const width = Number(attribute(tag, 'width'));
    if (width && width < 400) continue;
    candidates.push(src.split(/[?#]/)[0]);
  }
  return candidates;
}

const localImage = (src) =>
  src?.startsWith('/') && !src.startsWith('//')
    ? decodeURIComponent(src.split(/[?#]/)[0])
    : undefined;
const withAttributes = (tag, attributes) =>
  attributes.length
    ? tag.replace(/\s*\/?>$/, (end) => ` ${attributes.join(' ')}${end}`)
    : tag;

/**
 * Gives images intrinsic sizes (so the layout does not shift while they
 * load) and loading hints: the first article image is fetched early,
 * every other image lazily. `sizes` maps a local path to its pixel size.
 */
export function rewriteImages(html, sizes) {
  const articleStart = html.search(/<article\b/i);
  let prioritized = articleStart < 0;
  return html.replace(IMG, (tag, offset) => {
    const added = [];
    const size = sizes.get(localImage(attribute(tag, 'src')));
    if (size && !attribute(tag, 'width') && !attribute(tag, 'height'))
      added.push(`width="${size.width}"`, `height="${size.height}"`);
    const decorative = DECORATIVE.test(attribute(tag, 'class') ?? '');
    let next = tag;
    if (!prioritized && offset > articleStart && !decorative) {
      prioritized = true;
      next = next.replace(/\s+loading\s*=\s*("lazy"|'lazy'|lazy)/i, '');
      if (!attribute(next, 'fetchpriority')) added.push('fetchpriority="high"');
    } else if (!attribute(tag, 'loading')) {
      added.push('loading="lazy"');
      if (!attribute(tag, 'decoding')) added.push('decoding="async"');
    }
    return withAttributes(next, added);
  });
}

/** Rewrites `<img>` markup in every built page; see `rewriteImages`. */
export async function writeImageHints(dist) {
  const root = typeof dist === 'string' ? dist : fileURLToPath(dist);
  const sizes = new Map();
  let pages = 0;
  for await (const file of htmlFiles(root)) {
    const html = await readFile(file, 'utf8');
    const tags = html.match(IMG);
    if (!tags) continue;
    for (const tag of tags) {
      const path = localImage(attribute(tag, 'src'));
      if (!path || sizes.has(path)) continue;
      sizes.set(path, undefined);
      try {
        const meta = await sharp(join(root, path)).metadata();
        if (meta.width && meta.height)
          sizes.set(
            path,
            (meta.orientation ?? 1) >= 5
              ? { width: meta.height, height: meta.width }
              : { width: meta.width, height: meta.height }
          );
      } catch {
        // Missing or unreadable files keep their markup unchanged.
      }
    }
    const next = rewriteImages(stripRendererImagePreloads(html), sizes);
    if (next !== html) {
      pages += 1;
      await writeFile(file, next);
    }
  }
  return { pages, images: [...sizes.values()].filter(Boolean).length };
}

/** Visual width in em: CJK and full-width glyphs are wide, Latin is narrow. */
const glyphWidth = (char) =>
  /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/u.test(char)
    ? 1
    : /[A-Z0-9MW@%&]/.test(char)
      ? 0.66
      : 0.52;

/** Breaks a title into at most `maxLines` lines of `maxEm` width. */
export function wrapTitle(title, maxEm, maxLines) {
  const tokens = title.trim().match(/[A-Za-z0-9_.+#/'-]+|\s+|./gu) ?? [];
  const lines = [];
  let line = '';
  let width = 0;
  const push = () => {
    lines.push(line.trim());
    line = '';
    width = 0;
  };
  for (const token of tokens) {
    const tokenWidth = [...token].reduce(
      (sum, char) => sum + glyphWidth(char),
      0
    );
    if (/^\s+$/.test(token)) {
      if (line) {
        line += ' ';
        width += 0.3;
      }
      continue;
    }
    if (width + tokenWidth > maxEm && line) push();
    // A single word wider than a line is split by character.
    if (tokenWidth > maxEm) {
      for (const char of token) {
        if (width + glyphWidth(char) > maxEm) push();
        line += char;
        width += glyphWidth(char);
      }
      continue;
    }
    line += token;
    width += tokenWidth;
  }
  if (line.trim()) push();
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  const chars = [...kept[maxLines - 1]];
  let last = '';
  let lastWidth = 0;
  for (const char of chars) {
    if (lastWidth + glyphWidth(char) > maxEm - 1) break;
    last += char;
    lastWidth += glyphWidth(char);
  }
  kept[maxLines - 1] = `${last.trimEnd()}…`;
  return kept;
}

export function titleCardSvg({ title, date, label = SITE_TITLE }) {
  const lines = wrapTitle(title, 15.5, 3);
  const fontSize = lines.length > 2 ? 60 : 68;
  const lineHeight = fontSize * 1.32;
  const top = 300 - ((lines.length - 1) * lineHeight) / 2;
  const text = lines
    .map(
      (line, index) =>
        `<text x="96" y="${top + index * lineHeight}" font-size="${fontSize}" font-weight="700" fill="#1f2328">${escapeXml(line)}</text>`
    )
    .join('');
  const footer = [date, 'coldnew.github.io'].filter(Boolean).join('  ·  ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" font-family="${FONT}">
<rect width="${WIDTH}" height="${HEIGHT}" fill="#fbfaf7"/>
<rect x="0" y="0" width="16" height="${HEIGHT}" fill="#2f6fde"/>
${label ? `<text x="96" y="112" font-size="32" font-weight="600" fill="#2f6fde">${escapeXml(label)}</text>` : ''}
${text}
<line x1="96" y1="520" x2="${WIDTH - 96}" y2="520" stroke="#d8dee4" stroke-width="2"/>
<text x="96" y="570" font-size="28" fill="#57606a">${escapeXml(footer)}</text>
</svg>`;
}

async function exists(path) {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

async function* htmlFiles(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* htmlFiles(path);
    else if (entry.name.endsWith('.html')) yield path;
  }
}

async function imageCard(path) {
  const meta = await sharp(path).metadata();
  if ((meta.width ?? 0) < 400 || (meta.height ?? 0) < 200) return undefined;
  const inner = await sharp(path)
    .resize(WIDTH - 80, HEIGHT - 80, {
      fit: 'contain',
      background: '#ffffff',
    })
    .flatten({ background: '#ffffff' })
    .toBuffer();
  return sharp({
    create: {
      width: WIDTH,
      height: HEIGHT,
      channels: 3,
      background: '#ffffff',
    },
  })
    .composite([{ input: inner, gravity: 'center' }])
    .png();
}

/** Renders every `/og/*.png` the built pages reference but no file provides. */
export async function writeOgImages(dist) {
  const root = typeof dist === 'string' ? dist : fileURLToPath(dist);
  const jobs = new Map();
  for await (const file of htmlFiles(root)) {
    const html = await readFile(file, 'utf8');
    const image = metaContent(html, 'og:image');
    const path = image && new URL(image, SITE).pathname;
    if (!path?.startsWith('/og/') || jobs.has(path)) continue;
    jobs.set(path, html);
  }
  await mkdir(join(root, 'og'), { recursive: true });
  let fromContent = 0;
  for (const [path, html] of jobs) {
    const target = join(root, path);
    if (await exists(target)) continue;
    let card;
    for (const src of contentImageCandidates(html)) {
      const file = join(root, decodeURIComponent(src));
      if (!(await exists(file))) continue;
      try {
        card = await imageCard(file);
      } catch {
        card = undefined;
      }
      if (card) {
        fromContent += 1;
        break;
      }
    }
    if (!card) {
      const isSite = path === '/og/site.png';
      const published = metaContent(html, 'article:published_time');
      card = sharp(
        Buffer.from(
          titleCardSvg(
            isSite
              ? { title: SITE_TITLE, date: SITE_DESCRIPTION, label: '' }
              : {
                  title: metaContent(html, 'og:title') ?? SITE_TITLE,
                  date: published?.slice(0, 10),
                }
          )
        )
      ).png();
    }
    await writeFile(target, await card.toBuffer());
  }
  return { cards: jobs.size, fromContent };
}

/** Drops non-indexable URLs from sitemap XML and adds lastmod when known. */
export function filterSitemap(xml, lookup) {
  let removed = 0;
  const next = xml.replace(/<url>([\s\S]*?)<\/url>/g, (block, inner) => {
    const loc = inner.match(/<loc>([^<]+)<\/loc>/)?.[1];
    const page = loc && lookup(loc);
    if (page && !page.indexable) {
      removed += 1;
      return '';
    }
    if (!page?.lastmod || inner.includes('<lastmod>')) return block;
    return `<url>${inner.replace(/(<\/loc>)/, `$1<lastmod>${page.lastmod}</lastmod>`)}</url>`;
  });
  return { xml: next, removed };
}

export async function finalizeSitemap(dist) {
  const root = typeof dist === 'string' ? dist : fileURLToPath(dist);
  const files = (await readdir(root)).filter((name) =>
    /^sitemap-\d+\.xml$/.test(name)
  );
  let removed = 0;
  for (const name of files) {
    const xml = await readFile(join(root, name), 'utf8');
    const pages = new Map();
    for (const loc of xml.match(/(?<=<loc>)[^<]+(?=<\/loc>)/g) ?? []) {
      const path = decodeURIComponent(new URL(loc).pathname);
      const file = join(
        root,
        /\.html?$/.test(path) ? path : join(path, 'index.html')
      );
      let html;
      try {
        html = await readFile(file, 'utf8');
      } catch {
        continue;
      }
      const date =
        metaContent(html, 'article:modified_time') ??
        metaContent(html, 'article:published_time');
      pages.set(loc, {
        indexable: isIndexable(html),
        lastmod: date && !Number.isNaN(Date.parse(date)) ? date : undefined,
      });
    }
    const result = filterSitemap(xml, (loc) => pages.get(loc));
    removed += result.removed;
    await writeFile(join(root, name), result.xml);
  }
  // /sitemap.xml is where many tools look first; serve the index there too.
  try {
    await writeFile(
      join(root, 'sitemap.xml'),
      await readFile(join(root, 'sitemap-index.xml'))
    );
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  return { removed };
}
