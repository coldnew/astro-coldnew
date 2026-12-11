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
