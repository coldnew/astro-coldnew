import { fileURLToPath } from 'node:url';

/**
 * Vite alias that swaps `@yoopta/code` for a small stub; see
 * src/components/cms/yoopta-code-stub.ts for why.
 */
export const yooptaCodeAlias = {
  find: /^@yoopta\/code$/,
  replacement: fileURLToPath(
    new URL('../../src/components/cms/yoopta-code-stub.ts', import.meta.url)
  ),
};

const THEME_INDEX = /[\\/]@yoopta[\\/]themes-shadcn[\\/]dist[\\/]index\.js$/;

/**
 * Vite plugin that swaps the theme index's `./math.js` for a small stub; see
 * src/components/cms/yoopta-theme-math-stub.ts for why. Scoped to that one
 * importer so no other `./math.js` is touched.
 */
export const yooptaThemeMathStub = () => ({
  name: 'yoopta-theme-math-stub',
  enforce: 'pre',
  resolveId(source, importer) {
    if (source !== './math.js' || !importer || !THEME_INDEX.test(importer)) {
      return null;
    }
    return fileURLToPath(
      new URL(
        '../../src/components/cms/yoopta-theme-math-stub.ts',
        import.meta.url
      )
    );
  },
});
