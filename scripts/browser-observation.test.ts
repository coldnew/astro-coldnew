import { expect, test } from 'vitest';
import { createBrowserTools } from './browser-observation.mjs';

const tools = createBrowserTools({ origin: 'http://127.0.0.1:4321' });

test('site inspector accepts only the configured notes origin and page routes', async () => {
  for (const path of [
    'https://example.com/app',
    '//example.com/app',
    '/api/workspace/pages',
    '/app/../api/workspace/pages',
  ]) {
    await expect(tools.run('inspect_site', { path }, {})).rejects.toThrow();
  }
  await expect(
    tools.run('inspect_site', { path: '/app', width: 200 }, {})
  ).rejects.toThrow('390–1440');
});
