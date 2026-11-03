import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';

const root = path.resolve('dist');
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
    if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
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
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const articles = [
    '使用-omniroute-建置自己的-llm-gateway',
    'hackernews-上面的優質網站整理',
  ];
  for (const slug of articles) {
    for (const width of [390, 1200, 1600]) {
      await page.setViewportSize({ width, height: 900 });
      const response = await page.goto(
        `${origin}/blog/${encodeURIComponent(slug)}/`
      );
      assert.equal(response.status(), 200, `Missing article: ${slug}`);
      await page.locator('astro-island:not([ssr])').first().waitFor();
      await page.waitForFunction(() =>
        [...document.querySelectorAll('.mermaid')].every((element) =>
          element.querySelector('svg')
        )
      );
      const layout = await page.evaluate(() => ({
        width: innerWidth,
        pageWidth: document.documentElement.scrollWidth,
        titleVisible:
          document
            .querySelector('[data-pagefind-meta="title"]')
            ?.getBoundingClientRect().width > 0,
        articleWidth: document
          .querySelector('main article')
          .getBoundingClientRect().width,
        articleCenter: (() => {
          const rect = document
            .querySelector('main article')
            .getBoundingClientRect();
          return rect.left + rect.width / 2;
        })(),
        headerCenter: (() => {
          const rect = document
            .querySelector('header.hidden > div')
            ?.getBoundingClientRect();
          return rect ? rect.left + rect.width / 2 : null;
        })(),
        codeViewports: [
          ...document.querySelectorAll('figure.shiki [role="region"]'),
        ].map((element) => ({
          scrollable: ['auto', 'scroll'].includes(
            getComputedStyle(element).overflowX
          ),
          preservesLines:
            getComputedStyle(element.querySelector('pre')).whiteSpace === 'pre',
          overflow: element.scrollWidth > element.clientWidth,
        })),
      }));
      assert.ok(
        layout.pageWidth <= layout.width + 1,
        `${slug} overflows at ${width}px: ${layout.pageWidth}px`
      );
      assert.ok(
        layout.articleWidth <= 800,
        `Article reading column too wide: ${layout.articleWidth}px`
      );
      if (width >= 1024)
        assert.ok(
          Math.abs(layout.articleCenter - layout.headerCenter) <= 2,
          `Article is not centered under header at ${width}px`
        );
      assert.ok(layout.titleVisible, `Missing article title: ${slug}`);
      assert.ok(
        layout.codeViewports.every(
          (code) => code.scrollable && code.preservesLines
        ),
        'Code must preserve formatting and scroll independently'
      );
      if (slug.startsWith('使用-omniroute') && width === 390)
        assert.ok(
          layout.codeViewports.some((code) => code.overflow),
          'Long code must retain horizontal scrolling'
        );
      console.log(`Layout OK: ${slug} at ${width}px`);
    }
  }
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
