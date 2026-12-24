import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';

// A deploy child that ends before the state file can be updated: it closes
// on the next tick, well before any file I/O completes.
vi.mock('node:child_process', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:child_process')>()),
  spawn: () => {
    const child = Object.assign(new EventEmitter(), {
      pid: 4242,
      stdout: new EventEmitter(),
      stderr: new EventEmitter(),
    });
    process.nextTick(() => child.emit('close', 3));
    return child;
  },
}));

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});

test('the deploy child pid is recorded even when the child ends at once', async () => {
  const { createBlogDeployer } = await import('./blog-deploy.mjs');
  const root = await mkdtemp(path.join(os.tmpdir(), 'blog-deploy-pid-'));
  roots.push(root);
  const deployer = createBlogDeployer({
    root,
    stateDir: path.join(root, 'state'),
    manifest: async () => ({ entries: {} }),
    command: ['deploy', []],
    env: {},
    siteUrl: 'https://example.invalid',
  });
  await deployer.request();
  await deployer.idle();
  const state = JSON.parse(
    await readFile(path.join(root, 'state', 'state.json'), 'utf8')
  );
  expect(state.job).toMatchObject({ state: 'failed', childPid: 4242 });
});
