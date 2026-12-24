import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createBlogDeployer } from './blog-deploy.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});

async function setup({ exit = 0, serve = true } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'blog-deploy-'));
  roots.push(root);
  const script = path.join(root, 'deploy.mjs');
  // Fake deploy: prints the real script's stage lines and records its id.
  await writeFile(
    script,
    `import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
const repo = ${JSON.stringify(path.join(root, 'ref', 'coldnew.github.io'))};
mkdirSync(repo, { recursive: true });
writeFileSync(repo + '/build-info.json', JSON.stringify({ commit: 'c0ffee', dirty: true, deployId: process.env.BLOG_DEPLOY_ID }));
console.log('Building site...');
console.log('Syncing exact static output to deploy repo...');
console.log('Committing deploy changes...');
appendFileSync(${JSON.stringify(path.join(root, 'runs'))}, process.env.BLOG_DEPLOY_ID + '\\n');
process.exit(Number(process.env.FAKE_EXIT));`
  );
  const entries: Record<string, { snapshot: string }> = {
    a: { snapshot: 'a1' },
  };
  const runs = async () =>
    (await readFile(path.join(root, 'runs'), 'utf8').catch(() => ''))
      .split('\n')
      .filter(Boolean);
  const deployer = createBlogDeployer({
    root,
    stateDir: path.join(root, 'state'),
    manifest: async () => ({ entries }),
    command: [process.execPath, [script]],
    env: { ...process.env, FAKE_EXIT: String(exit) },
    siteUrl: 'https://example.invalid',
    livePollMs: 5,
    liveTimeoutMs: 200,
    fetchImpl: (async () => {
      const ids = await runs();
      return new Response(
        JSON.stringify({ deployId: serve ? ids.at(-1) : 'old' }),
        { status: 200 }
      );
    }) as typeof fetch,
  });
  return { root, deployer, entries, runs };
}

test('starting a server never deploys without a publish request', async () => {
  const f = await setup();
  await f.deployer.resume();
  await f.deployer.idle();
  expect(await f.runs()).toHaveLength(0);
  expect(await f.deployer.status('a')).toMatchObject({
    pending: false,
    job: null,
  });
});

test('publishing deploys and marks the article live only after the site serves this build', async () => {
  const f = await setup();
  expect((await f.deployer.status('a')).page).toBe('unknown');
  await f.deployer.request();
  await f.deployer.idle();
  const status = await f.deployer.status('a');
  expect(status).toMatchObject({
    page: 'live',
    pending: false,
    job: { state: 'succeeded', stage: 'live' },
  });
  expect(await f.runs()).toHaveLength(1);
  // The job keeps the source the build recorded, dirty tree included.
  expect(status.job?.source).toEqual({ commit: 'c0ffee', dirty: true });

  // A newer publish of the same article is pending until deployed again.
  f.entries.a = { snapshot: 'a2' };
  expect((await f.deployer.status('a')).page).toBe('pending');
  await f.deployer.request();
  await f.deployer.idle();
  expect((await f.deployer.status('a')).page).toBe('live');
  // Withdrawn articles are not live after the next deploy.
  delete f.entries.a;
  await f.deployer.request();
  await f.deployer.idle();
  expect((await f.deployer.status('a')).page).toBe('private');
});

test('a failed deploy is reported with its log and is not retried until asked', async () => {
  const f = await setup({ exit: 3 });
  await f.deployer.request();
  await f.deployer.idle();
  const status = await f.deployer.status('a');
  expect(status.page).toBe('unknown');
  expect(status.job).toMatchObject({ state: 'failed', stage: 'committing' });
  expect(status.job?.error).toContain('3');
  expect(status.job?.log).toContain('Committing deploy changes...');
  await f.deployer.resume();
  await f.deployer.idle();
  expect(await f.runs()).toHaveLength(1);
  await f.deployer.retry();
  await f.deployer.idle();
  expect(await f.runs()).toHaveLength(2);
});

test('a pushed build the site never serves is not called live', async () => {
  const f = await setup({ serve: false });
  await f.deployer.request();
  await f.deployer.idle();
  expect(await f.deployer.status('a')).toMatchObject({
    page: 'unknown',
    job: { state: 'failed', stage: 'waiting-live' },
  });
});

test('requests during a deploy are coalesced into one follow-up deploy', async () => {
  const f = await setup();
  await Promise.all([
    f.deployer.request(),
    f.deployer.request(),
    f.deployer.request(),
  ]);
  await f.deployer.idle();
  await f.deployer.idle();
  expect((await f.runs()).length).toBeLessThanOrEqual(2);
  expect((await f.deployer.status('a')).page).toBe('live');
});

test('a deploy left running by a stopped server is redone on resume', async () => {
  const f = await setup();
  await mkdir(path.join(f.root, 'state'));
  await writeFile(
    path.join(f.root, 'state', 'state.json'),
    JSON.stringify({
      version: 1,
      requested: 1,
      job: {
        id: 'old',
        state: 'running',
        stage: 'building',
        request: 1,
        entries: {},
        pid: 999_999_999,
        childPid: 999_999_998,
      },
      live: null,
    })
  );
  expect((await f.deployer.status('a')).job?.state).toBe('interrupted');
  await f.deployer.resume();
  await f.deployer.idle();
  expect(await f.runs()).toHaveLength(1);
  expect((await f.deployer.status('a')).page).toBe('live');
});

test('status() names the deploy target without secrets', async () => {
  const f = await setup();
  const { target } = await f.deployer.status();
  expect(target?.branch).toBe('master');
  expect(target?.repo).toMatch(/^[\w.-]+\/[\w.-]+$/);
});

test('pages() reports every published article with the same states as status()', async () => {
  const f = await setup();
  f.entries.b = { snapshot: 'b1' };
  expect(await f.deployer.pages()).toEqual({ a: 'unknown', b: 'unknown' });
  await f.deployer.request();
  await f.deployer.idle();
  expect(await f.deployer.pages()).toEqual({ a: 'live', b: 'live' });
  f.entries.b = { snapshot: 'b2' };
  const pages = await f.deployer.pages();
  expect(pages).toEqual({ a: 'live', b: 'pending' });
  expect(pages.b).toBe((await f.deployer.status('b')).page);
});

test('check() makes a timed-out push live once the site serves it', async () => {
  const f = await setup({ serve: false });
  await f.deployer.request();
  await f.deployer.idle();
  const [id] = await f.runs();
  const late = createBlogDeployer({
    root: f.root,
    stateDir: path.join(f.root, 'state'),
    manifest: async () => ({ entries: f.entries }),
    siteUrl: 'https://example.invalid',
    fetchImpl: (async () =>
      new Response(
        JSON.stringify({ deployId: id, commit: 'abc', builtAt: 'then' }),
        { status: 200 }
      )) as typeof fetch,
  });
  expect(await late.check()).toMatchObject({
    job: { state: 'succeeded', stage: 'live' },
    live: { deployId: id },
    site: { deployId: id, commit: 'abc' },
  });
  expect(await late.status('a')).toMatchObject({ page: 'live' });
});

test('check() records a build it did not deploy without calling pages live', async () => {
  const f = await setup({ serve: false });
  const other = createBlogDeployer({
    root: f.root,
    stateDir: path.join(f.root, 'state'),
    manifest: async () => ({ entries: f.entries }),
    siteUrl: 'https://example.invalid',
    fetchImpl: (async () =>
      new Response(JSON.stringify({ deployId: 'elsewhere' }), {
        status: 200,
      })) as typeof fetch,
  });
  expect(await other.check()).toMatchObject({
    live: null,
    site: { deployId: 'elsewhere' },
  });
  expect(await other.status('a')).toMatchObject({ page: 'unknown' });

  const down = createBlogDeployer({
    root: f.root,
    stateDir: path.join(f.root, 'state'),
    manifest: async () => ({ entries: f.entries }),
    siteUrl: 'https://example.invalid',
    fetchImpl: (async () => new Response('', { status: 503 })) as typeof fetch,
  });
  expect((await down.check()).site?.error).toContain('HTTP 503');
});

async function deployRepo(root: string) {
  const { execFileSync } = await import('node:child_process');
  const repo = path.join(root, 'site-repo');
  await mkdir(repo, { recursive: true });
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', repo, ...args], {
      env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' },
    })
      .toString()
      .trim();
  git('init', '-q');
  git(
    '-c',
    'user.name=t',
    '-c',
    'user.email=t@t',
    'commit',
    '-q',
    '--allow-empty',
    '-m',
    'x'
  );
  return { repo, sha: git('rev-parse', 'HEAD') };
}

test('a failed GitHub Pages build fails the deploy without waiting out the timeout', async () => {
  const f = await setup({ serve: false });
  const { repo, sha } = await deployRepo(f.root);
  const asked: string[] = [];
  const deployer = createBlogDeployer({
    root: f.root,
    stateDir: path.join(f.root, 'state2'),
    manifest: async () => ({ entries: f.entries }),
    command: [process.execPath, [path.join(f.root, 'deploy.mjs')]],
    env: { ...process.env, FAKE_EXIT: '0', GIT_CONFIG_GLOBAL: '/dev/null' },
    siteUrl: 'https://example.invalid',
    livePollMs: 5,
    liveTimeoutMs: 60_000,
    fetchImpl: (async () =>
      new Response(JSON.stringify({ deployId: 'old' }))) as typeof fetch,
    deployRepo: repo,
    pagesRepo: 'me/site',
    pagesRun: async (repoName: string, commit: string) => {
      asked.push(`${repoName}@${commit}`);
      return {
        status: 'completed',
        conclusion: 'failure',
        url: 'https://gh/run/1',
      };
    },
  });
  const started = Date.now();
  await deployer.request();
  await deployer.idle();
  expect(Date.now() - started).toBeLessThan(30_000);
  expect(asked[0]).toBe(`me/site@${sha}`);
  expect(await deployer.status('a')).toMatchObject({
    job: {
      state: 'failed',
      commit: sha,
      pages: { conclusion: 'failure', url: 'https://gh/run/1' },
      error: expect.stringContaining('GitHub Pages 建置失敗'),
    },
  });
});

test('a successful deploy records its Pages run and duration', async () => {
  const f = await setup();
  const { repo } = await deployRepo(f.root);
  const deployer = createBlogDeployer({
    root: f.root,
    stateDir: path.join(f.root, 'state2'),
    manifest: async () => ({ entries: f.entries }),
    command: [process.execPath, [path.join(f.root, 'deploy.mjs')]],
    env: { ...process.env, FAKE_EXIT: '0', GIT_CONFIG_GLOBAL: '/dev/null' },
    siteUrl: 'https://example.invalid',
    livePollMs: 5,
    liveTimeoutMs: 200,
    fetchImpl: (async () =>
      new Response(
        JSON.stringify({ deployId: (await f.runs()).at(-1) })
      )) as typeof fetch,
    deployRepo: repo,
    pagesRun: async () => ({
      status: 'completed',
      conclusion: 'success',
      url: 'u',
    }),
  });
  await deployer.request();
  await deployer.idle();
  const status = await deployer.status('a');
  expect(status).toMatchObject({
    page: 'live',
    job: { state: 'succeeded', pages: { conclusion: 'success' } },
  });
  expect(status.lastDurationMs).toBeGreaterThanOrEqual(0);
});

async function stepDeployer(body: string) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'blog-deploy-steps-'));
  roots.push(root);
  const script = path.join(root, 'deploy.mjs');
  const idFile = path.join(root, 'id');
  await writeFile(
    script,
    `import { writeFileSync } from 'node:fs';
writeFileSync(${JSON.stringify(idFile)}, process.env.BLOG_DEPLOY_ID);
${body}`
  );
  return createBlogDeployer({
    root,
    stateDir: path.join(root, 'state'),
    manifest: async () => ({ entries: { a: { snapshot: 'a1' } } }),
    command: [process.execPath, [script]],
    env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' },
    siteUrl: 'https://example.invalid',
    livePollMs: 5,
    liveTimeoutMs: 200,
    fetchImpl: (async () =>
      new Response(
        JSON.stringify({
          deployId: await readFile(idFile, 'utf8').catch(() => ''),
        })
      )) as typeof fetch,
  });
}

test('deploy.sh step markers become a step list with their own logs', async () => {
  // A marker split across two writes, as a pipe may deliver it.
  const deployer = await stepDeployer(`
process.stdout.write('::step::node scripts/export-blog.mjs\\nexporting 1\\n');
process.stdout.write('::st');
await new Promise((r) => setTimeout(r, 20));
process.stdout.write('ep::astro build\\nbuilt\\n');
console.error('warning on stderr');
`);
  await deployer.request();
  await deployer.idle();
  const { job, lastSteps } = await deployer.status();
  const steps = job?.steps ?? [];
  expect(job?.state).toBe('succeeded');
  expect(steps.map((step) => step.name)).toEqual([
    'node scripts/export-blog.mjs',
    'astro build',
    'github-pages',
  ]);
  expect(steps[0]).toMatchObject({ state: 'succeeded', log: ['exporting 1'] });
  expect(steps[1].log).toEqual(['built', 'warning on stderr']);
  for (const step of steps)
    expect(step).toMatchObject({
      state: 'succeeded',
      finishedAt: expect.any(String),
    });
  expect(lastSteps.map((step) => step.name)).toEqual(steps.map((s) => s.name));
});

test('a failing step is marked failed and later steps never appear', async () => {
  const deployer = await stepDeployer(`
console.log('::step::ok');
console.log('::step::broken');
console.log('boom');
process.exit(2);
`);
  await deployer.request();
  await deployer.idle();
  const { job, lastSteps } = await deployer.status();
  expect(job?.state).toBe('failed');
  expect(job?.steps).toMatchObject([
    { name: 'ok', state: 'succeeded' },
    { name: 'broken', state: 'failed', log: ['boom'] },
  ]);
  expect(lastSteps).toEqual([]);
});

test('resume waits for a stopped deploy’s leftover children before deploying again', async () => {
  const { spawn } = await import('node:child_process');
  const f = await setup();
  // A group whose leader exits at once while a child keeps running, like
  // deploy.sh killed while its export still runs.
  const leader = spawn('sh', ['-c', 'sleep 1.5 & exit 0'], {
    detached: true,
    stdio: 'ignore',
  });
  await new Promise((resolve) => leader.on('exit', resolve));
  await mkdir(path.join(f.root, 'state'));
  await writeFile(
    path.join(f.root, 'state', 'state.json'),
    JSON.stringify({
      version: 1,
      requested: 1,
      job: {
        id: 'old',
        state: 'running',
        stage: 'building',
        request: 1,
        entries: {},
        pid: 999_999_999,
        childPid: leader.pid,
      },
      live: null,
    })
  );
  const started = Date.now();
  await f.deployer.resume();
  await f.deployer.idle();
  expect(Date.now() - started).toBeGreaterThanOrEqual(1000);
  expect(await f.runs()).toHaveLength(1);
});
