import { execFileSync } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';
import { stageStaticOutput } from './stage-static-output.mjs';

test('stages exact case even with ignorecase, keeps old article URLs, and drops obsolete output', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'deploy-case-'));
  const target = path.join(root, 'repo');
  const source = path.join(root, 'dist');
  const old = 'blog/用-Clojure-寫-Hello-World/index.html';
  const canonical = 'blog/用-clojure-寫-hello-world/index.html';
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', target, ...args], { encoding: 'utf8' });
  try {
    await mkdir(path.dirname(path.join(target, old)), { recursive: true });
    await mkdir(path.dirname(path.join(source, canonical)), {
      recursive: true,
    });
    await writeFile(path.join(target, old), 'old article');
    await writeFile(path.join(target, 'obsolete.html'), 'old output');
    git('init');
    git('config', 'user.name', 'Deployment test');
    git('config', 'user.email', 'deployment@example.invalid');
    git('config', 'core.ignorecase', 'true');
    git('add', '-A');
    git('commit', '-m', 'Initial output');
    await writeFile(path.join(source, 'index.html'), 'home');
    await writeFile(path.join(source, '.nojekyll'), '');
    await writeFile(
      path.join(source, canonical),
      '<link rel="canonical" href="/blog/用-clojure-寫-hello-world/">new article'
    );
    const result = await stageStaticOutput(source, target);
    expect(result.aliases).toEqual([{ from: old, canonical }]);
    const files = git('ls-tree', '-rz', '--name-only', result.tree)
      .split('\0')
      .filter(Boolean);
    expect(files.sort()).toEqual(
      ['.nojekyll', 'index.html', canonical, old].sort()
    );
    expect(git('show', `:${canonical}`)).toContain('new article');
    expect(git('show', `:${old}`)).toBe(git('show', `:${canonical}`));
    // The fix must survive the next deployment, rather than relying on git mv once.
    git('commit', '-m', 'Exact output');
    expect((await stageStaticOutput(source, target)).tree).toBe(result.tree);
    // Reject unsupported artifacts without corrupting the deployment index.
    const index = path.join(target, '.git/index');
    const before = await readFile(index);
    await symlink(
      path.join(source, 'index.html'),
      path.join(source, 'unsafe.html')
    );
    await expect(stageStaticOutput(source, target)).rejects.toThrow('symlinks');
    expect(await readFile(index)).toEqual(before);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
