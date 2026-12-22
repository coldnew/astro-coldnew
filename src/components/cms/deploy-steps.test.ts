import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { DeploySteps } from './DeploySettings';

const at = (seconds: number) =>
  new Date(1_000_000 + seconds * 1000).toISOString();
const steps = [
  {
    name: 'node scripts/export-blog.mjs',
    state: 'succeeded' as const,
    startedAt: at(0),
    finishedAt: at(65),
    log: ['done'],
  },
  {
    name: 'astro build',
    state: 'running' as const,
    startedAt: at(65),
    log: ['building'],
  },
];
const estimates = [
  { name: 'node scripts/export-blog.mjs', durationMs: 60_000 },
  { name: 'astro build', durationMs: 90_000 },
  { name: 'git push origin master', durationMs: 4_000 },
];

test('deploy steps show done, running with its usual time, and what comes next', () => {
  const html = renderToStaticMarkup(
    createElement(DeploySteps, { steps, running: true, estimates })
  );
  expect(html).toContain('匯出文章與浮水印圖片');
  expect(html).toContain('1 分 5 秒');
  expect(html).toMatch(/data-state="running"><details open="">/);
  expect(html).toContain('／約 1 分 30 秒');
  expect(html).toMatch(/data-state="waiting".*推送到 GitHub.*約 4 秒/);
  expect(html).toContain(
    '<code class="notes-deploy-command">astro build</code>'
  );
});

test('a running step of a job that is no longer running shows as interrupted', () => {
  const html = renderToStaticMarkup(
    createElement(DeploySteps, { steps, running: false, estimates })
  );
  expect(html).toContain('data-state="interrupted"');
  expect(html).not.toContain('data-state="waiting"');
});
