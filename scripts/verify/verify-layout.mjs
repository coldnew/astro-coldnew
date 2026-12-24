import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startStaticPreview } from '../publish/static-preview.mjs';

const preview = await startStaticPreview();
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const origin = preview.origin;
  const articles = [
    '使用-omniroute-建置自己的-llm-gateway',
    'hackernews-上面的優質網站整理',
    '在-emacs-下使用-mu4e-收發郵件',
  ];
  for (const slug of articles) {
    for (const width of [390, 1024, 1200, 1600]) {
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
        hasHeadings:
          document.querySelectorAll(
            '[data-pagefind-body] h1, [data-pagefind-body] h2, [data-pagefind-body] h3'
          ).length > 0,
        sideTocVisible: (() => {
          const toc = document.querySelector('.docs-toc');
          return Boolean(toc && getComputedStyle(toc).display !== 'none');
        })(),
        compactTocVisible: (() => {
          const toc = document.querySelector('.docs-toc-compact');
          return Boolean(toc && getComputedStyle(toc).display !== 'none');
        })(),
        tocTypography: [
          ...document.querySelectorAll('.docs-toc-list > li'),
        ].map((item) => {
          const link = item.querySelector('a');
          const heading = document.getElementById(
            decodeURIComponent(new URL(link.href).hash.slice(1))
          );
          return {
            level: Number(item.getAttribute('data-toc-level')),
            headingLevel: Number(item.getAttribute('data-heading-level')),
            actualHeadingLevel: Number(heading?.tagName.slice(1)),
            fontSize: parseFloat(getComputedStyle(link).fontSize),
            fontWeight: getComputedStyle(link).fontWeight,
            indent: parseFloat(getComputedStyle(item).paddingInlineStart),
          };
        }),
        tocLinksValid: [
          ...document.querySelectorAll('.docs-toc a, .docs-toc-compact a'),
        ].every((link) =>
          Boolean(
            document.getElementById(
              decodeURIComponent(new URL(link.href).hash.slice(1))
            )
          )
        ),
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
      if (layout.hasHeadings) {
        assert.equal(
          layout.sideTocVisible,
          width >= 1024,
          `Wrong right-side TOC visibility at ${width}px`
        );
        assert.equal(
          layout.compactTocVisible,
          width < 1024,
          `Missing compact TOC at ${width}px`
        );
        assert.ok(layout.tocLinksValid, 'TOC contains broken heading anchors');
        const baseLevel = Math.min(
          ...layout.tocTypography.map((item) => item.actualHeadingLevel)
        );
        for (const item of layout.tocTypography) {
          assert.equal(
            item.headingLevel,
            item.actualHeadingLevel,
            'TOC depth differs from rendered heading'
          );
          assert.equal(
            item.level,
            item.actualHeadingLevel - baseLevel,
            'TOC root must use the shallowest article heading'
          );
          assert.equal(
            item.fontSize,
            item.level === 0 ? 14 : item.level === 1 ? 13 : 12,
            'TOC font does not reflect heading hierarchy'
          );
          assert.equal(item.fontWeight, item.level === 0 ? '500' : '400');
          assert.equal(
            item.indent,
            Math.min(item.level, 3) * 12,
            'TOC indentation must follow heading hierarchy'
          );
        }
        if (width < 1024) {
          await page.locator('.docs-toc-compact summary').click();
          await page.locator('.docs-toc-compact a').first().click();
          assert.ok(
            await page.evaluate(() => Boolean(location.hash)),
            'Compact TOC link did not navigate'
          );
        } else if (slug.startsWith('使用-omniroute')) {
          await page.evaluate(() => scrollTo(0, 700));
          const top = await page
            .locator('.docs-toc')
            .evaluate((element) => element.getBoundingClientRect().top);
          assert.ok(top >= 55 && top <= 57, `TOC is not sticky: ${top}px`);
        }
      }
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
    await page.setViewportSize({ width: 1200, height: 900 });
    const before = await page.locator('main article').boundingBox();
    await page
      .getByRole('button', { name: 'Open sidebar', exact: true })
      .click();
    const after = await page.locator('main article').boundingBox();
    assert.equal(after.x, before.x, 'Navigation drawer moved the article');
    assert.equal(
      after.width,
      before.width,
      'Navigation drawer narrowed the article'
    );
    const sideTocVisible = (await page.locator('.docs-toc').count())
      ? await page
          .locator('.docs-toc')
          .evaluate((element) => getComputedStyle(element).display !== 'none')
      : false;
    if (await page.locator('.docs-toc').count())
      assert.ok(
        sideTocVisible,
        'Opening navigation must not hide the right TOC'
      );
    await page
      .getByRole('button', { name: 'Close sidebar', exact: true })
      .click();
    console.log(`Overlay navigation preserves article and TOC: ${slug}`);
  }
} finally {
  await browser?.close();
  await preview.close();
}
