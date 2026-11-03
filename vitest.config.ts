import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['astro/**/*.test.ts', 'scripts/**/*.test.ts', 'src/**/*.test.ts'],
    testTimeout: 10000,
  },
});
