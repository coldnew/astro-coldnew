import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['astro/org/**/*.test.ts'],
    testTimeout: 10000,
  },
});
