// @ts-check
import { ContentError } from '../content/content-errors.mjs';

const MAX_SCREENSHOT_BYTES = 2 * 1024 * 1024;

export const BROWSER_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'inspect_site',
      description:
        'Open this notes website in a fresh browser, read the visible text, and inspect a screenshot. This is not the user’s current tab or unsaved editor state.',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description:
              'A path on this site: /app or /preview (query allowed).',
          },
          width: {
            type: 'integer',
            description: 'Viewport width, 390–1440 CSS pixels; default 390.',
          },
        },
      },
    },
  },
];

/** @param {string} value */
function baseOrigin(value) {
  const origin = new URL(value);
  if (
    !['http:', 'https:'].includes(origin.protocol) ||
    origin.username ||
    origin.password
  )
    throw new Error('NOTES_BROWSER_ORIGIN must be an HTTP(S) origin');
  return origin.origin;
}

/**
 * @param {{ origin: string }} options
 */
export function createBrowserTools({ origin }) {
  const base = baseOrigin(origin);
  /**
   * @param {string} name
   * @param {Record<string, unknown>} args
   * @param {{ signal?: AbortSignal }} context
   */
  async function run(name, args, context) {
    if (name !== 'inspect_site') return { error: `未知工具 ${name}` };
    const requested = String(args.path ?? '/app');
    if (
      !/^\/(?:app|preview)(?:[/?#]|$)/.test(requested) ||
      requested.startsWith('//')
    )
      throw new ContentError('只可檢視本站的 /app 或 /preview', 400);
    const url = new URL(requested, base);
    if (url.origin !== base || !['/app', '/preview'].includes(url.pathname))
      throw new ContentError('網站路徑無效', 400);
    const width = args.width === undefined ? 390 : Number(args.width);
    if (!Number.isInteger(width) || width < 390 || width > 1440)
      throw new ContentError('瀏覽器寬度須為 390–1440', 400);
    context.signal?.throwIfAborted();
    const { chromium } = await import('playwright');
    const browser = await chromium.launch({ headless: true });
    const stop = () => void browser.close();
    context.signal?.addEventListener('abort', stop, { once: true });
    try {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      page.setDefaultTimeout(10_000);
      await page.route('**/*', (route) => {
        try {
          if (new URL(route.request().url()).origin === base)
            return route.continue();
        } catch {
          // Invalid or cross-origin subresources are not needed to inspect this site.
        }
        return route.abort();
      });
      await page.goto(url.href, {
        waitUntil: 'domcontentloaded',
        timeout: 15_000,
      });
      if (url.pathname === '/app')
        await page
          .locator('.cms-shell')
          .waitFor({ timeout: 10_000 })
          .catch(() => {});
      context.signal?.throwIfAborted();
      const [title, visibleText, finalUrl, screenshot] = await Promise.all([
        page.title(),
        page
          .locator('body')
          .innerText()
          .then((value) => value.slice(0, 12_000)),
        page.url(),
        page.screenshot({ type: 'jpeg', quality: 60, scale: 'css' }),
      ]);
      if (screenshot.byteLength > MAX_SCREENSHOT_BYTES)
        throw new ContentError('網站截圖超過大小上限', 413);
      return {
        title,
        url: finalUrl,
        width,
        visibleText,
        images: [
          {
            path: 'site-screenshot.jpg',
            alt: `${title} 的網站截圖`,
            bytes: screenshot.byteLength,
            dataUrl: `data:image/jpeg;base64,${screenshot.toString('base64')}`,
          },
        ],
      };
    } finally {
      context.signal?.removeEventListener('abort', stop);
      await browser.close();
    }
  }
  return { run };
}
