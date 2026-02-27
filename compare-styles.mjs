import { chromium } from 'playwright';

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 1024 },
  });

  // Capture blog codeblock
  const blogPage = await context.newPage();
  await blogPage.goto('http://localhost:4321/blog/markdown-style-guide/');
  await blogPage.waitForTimeout(1000);

  // Find first codeblock
  const blogCodeblock = await blogPage.locator('figure.shiki').first();
  await blogCodeblock.screenshot({
    path: '.agent-screenshots/blog-codeblock-compare.png',
  });

  // Get computed styles
  const blogStyles = await blogCodeblock.evaluate((el) => {
    const styles = window.getComputedStyle(el);
    const region = el.querySelector('[role="region"]');
    const regionStyles = region ? window.getComputedStyle(region) : null;
    const pre = el.querySelector('pre');
    const preStyles = pre ? window.getComputedStyle(pre) : null;
    const code = el.querySelector('code');
    const codeStyles = code ? window.getComputedStyle(code) : null;
    const line = el.querySelector('.line');
    const lineStyles = line ? window.getComputedStyle(line) : null;

    return {
      figure: {
        background: styles.backgroundColor,
        border: styles.border,
        borderRadius: styles.borderRadius,
        boxShadow: styles.boxShadow,
        padding: styles.padding,
        margin: styles.margin,
      },
      region: regionStyles
        ? {
            padding: regionStyles.padding,
            overflow: regionStyles.overflow,
          }
        : null,
      pre: preStyles
        ? {
            background: preStyles.backgroundColor,
            padding: preStyles.padding,
            margin: preStyles.margin,
          }
        : null,
      code: codeStyles
        ? {
            fontSize: codeStyles.fontSize,
            lineHeight: codeStyles.lineHeight,
            background: codeStyles.backgroundColor,
          }
        : null,
      line: lineStyles
        ? {
            padding: lineStyles.padding,
            minHeight: lineStyles.minHeight,
          }
        : null,
    };
  });

  // Capture reference codeblock
  const refPage = await context.newPage();
  await refPage.goto('http://localhost:3000/');
  await refPage.waitForTimeout(1000);

  // Find first codeblock
  const refCodeblock = await refPage.locator('figure.shiki').first();
  await refCodeblock.screenshot({
    path: '.agent-screenshots/ref-codeblock-compare.png',
  });

  // Get computed styles
  const refStyles = await refCodeblock.evaluate((el) => {
    const styles = window.getComputedStyle(el);
    const region = el.querySelector('[role="region"]');
    const regionStyles = region ? window.getComputedStyle(region) : null;
    const pre = el.querySelector('pre');
    const preStyles = pre ? window.getComputedStyle(pre) : null;
    const code = el.querySelector('code');
    const codeStyles = code ? window.getComputedStyle(code) : null;
    const line = el.querySelector('.line');
    const lineStyles = line ? window.getComputedStyle(line) : null;

    return {
      figure: {
        background: styles.backgroundColor,
        border: styles.border,
        borderRadius: styles.borderRadius,
        boxShadow: styles.boxShadow,
        padding: styles.padding,
        margin: styles.margin,
      },
      region: regionStyles
        ? {
            padding: regionStyles.padding,
            overflow: regionStyles.overflow,
          }
        : null,
      pre: preStyles
        ? {
            background: preStyles.backgroundColor,
            padding: preStyles.padding,
            margin: preStyles.margin,
          }
        : null,
      code: codeStyles
        ? {
            fontSize: codeStyles.fontSize,
            lineHeight: codeStyles.lineHeight,
            background: codeStyles.backgroundColor,
          }
        : null,
      line: lineStyles
        ? {
            padding: lineStyles.padding,
            minHeight: lineStyles.minHeight,
          }
        : null,
    };
  });

  console.log('\n=== BLOG STYLES ===');
  console.log(JSON.stringify(blogStyles, null, 2));

  console.log('\n=== REFERENCE STYLES ===');
  console.log(JSON.stringify(refStyles, null, 2));

  await browser.close();
})();
