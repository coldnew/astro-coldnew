import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'astro/mdx/**/*.test.{ts,tsx}',
      'scripts/**/*.test.{ts,tsx}',
      'src/**/*.test.{ts,tsx}',
    ],
    testTimeout: 10000,
  },
});
