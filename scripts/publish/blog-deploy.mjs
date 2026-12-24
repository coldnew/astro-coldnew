// @ts-check
// Publishing = live on the site. After a publish/withdraw, a background job
// runs scripts/deploy.sh (build → release checks → sync → commit → push to
// GitHub Pages) and then waits until the site serves this job's build-info.
// Only then are the job's article versions recorded as live.
//
// State is runtime data (never in Git): <stateDir>/state.json. One process at
// a time runs deploys (<stateDir>/lock); others only record requests.
import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

/** @import { ChildProcessByStdio } from 'node:child_process' */
/** @import { Readable } from 'node:stream' */

/**
 * The deploy job as state.json records it.
 * @typedef {{
 *   id: string,
 *   state: string,
 *   stage: string,
 *   request: number,
 *   entries: Record<string, string>,
 *   startedAt: string,
 *   pid: number,
 *   childPid?: number,
 *   finishedAt?: string,
 *   error?: string,
 *   log?: string[],
 *   commit?: string,
 *   source?: { commit: string | null, dirty: boolean | null },
 *   pages?: PagesRun,
 *   steps?: DeployStep[],
 * }} DeployJob
 * One step of a deploy, opened by a `::step::<command>` line from deploy.sh.
 * @typedef {{
 *   name: string,
 *   state: 'running' | 'succeeded' | 'failed',
 *   startedAt: string,
 *   finishedAt?: string,
 *   log: string[],
 * }} DeployStep
 * The GitHub Pages run for the pushed commit; `error` when it could not be read.
 * @typedef {{
 *   status?: string,
 *   conclusion?: string | null,
 *   url?: string,
 *   checkedAt: string,
 *   error?: string,
 * }} PagesRun
 * @typedef {{
 *   version: number,
 *   requested: number,
 *   job: DeployJob | null,
 *   live: { deployId: string, entries: Record<string, string>, at?: string } | null,
 *   site?: SiteCheck,
 *   lastDurationMs?: number,
 *   lastSteps?: { name: string, durationMs: number }[],
 * }} DeployState
 * What the public site answered when last asked; `error` when it did not.
 * @typedef {{
 *   checkedAt: string,
 *   deployId?: string,
 *   commit?: string,
 *   builtAt?: string,
 *   error?: string,
 * }} SiteCheck
 */

/** @type {[RegExp, string][]} */
const STAGES = [
  [/^Building site/, 'building'],
  [/^> .*verify|^Verif/i, 'verifying'],
  [/^Syncing exact static output/, 'syncing'],
  [/^Committing deploy changes/, 'committing'],
  [/^To |push/i, 'pushing'],
];
const LOG_LINES = 40;
const STEP_MARK = '::step::';
// The deployer's own last step, after deploy.sh has pushed.
export const PAGES_STEP = 'github-pages';
const SAVE_LOG_MS = 2000;

/**
 * @param {string} bin
 * @param {string[]} args
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {Promise<string>}
 */
function run(bin, args, env = process.env) {
  return new Promise((resolve, reject) =>
    execFile(bin, args, { timeout: 30_000, env }, (error, stdout, stderr) =>
      error
        ? reject(new Error(stderr.trim() || error.message))
        : resolve(stdout)
    )
  );
}

/**
 * The newest GitHub Pages build for a commit, read with the gh CLI (its own
 * login; no token is stored here). Null when GitHub has not started one.
 * shortcut: needs `gh` logged in on this host; a deploy profile with its own
 * credentials (docs/publication-delivery.md) replaces it.
 * @param {string} repo owner/name
 * @param {string} sha
 */
async function ghPagesRun(repo, sha) {
  const out = await run('gh', [
    'api',
    `repos/${repo}/actions/runs?head_sha=${sha}&per_page=10`,
  ]);
  const runs = JSON.parse(out).workflow_runs ?? [];
  const pages = runs.find(
    (/** @type {any} */ r) => r.name === 'pages-build-deployment'
  );
  return pages
    ? {
        status: String(pages.status),
        conclusion: pages.conclusion ?? null,
        url: String(pages.html_url),
      }
    : null;
}

/**
 * Whether any process of a deploy's process group is still running.
 * @param {any} pid the group leader's pid, read back from JSON
 */
function aliveGroup(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 1) return false;
  try {
    process.kill(-pid, 0);
    return true;
  } catch (error) {
    return /** @type {NodeJS.ErrnoException} */ (error).code === 'EPERM';
  }
}

/** @param {any} pid a pid read back from JSON, possibly missing */
function alive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return /** @type {NodeJS.ErrnoException} */ (error).code === 'EPERM';
  }
}

/**
 * @param {{
 *   root: string,
 *   stateDir?: string,
 *   manifest: () => Promise<{ entries?: Record<string, { snapshot: string }> }>,
 *   siteUrl?: string,
 *   command?: [string, string[]],
 *   fetchImpl?: typeof fetch,
 *   liveTimeoutMs?: number,
 *   livePollMs?: number,
 *   env?: NodeJS.ProcessEnv,
 *   deployRepo?: string,
 *   pagesRepo?: string,
 *   pagesRun?: (repo: string, sha: string) => Promise<{ status: string, conclusion: string | null, url: string } | null>,
 * }} options
 */
export function createBlogDeployer({
  root,
  stateDir = path.join(root, '.generated', 'blog-deploy'),
  manifest,
  siteUrl = process.env.BLOG_SITE_URL || 'https://coldnew.github.io',
  command = ['bash', [path.join(root, 'scripts/deploy.sh')]],
  fetchImpl = fetch,
  liveTimeoutMs = 20 * 60_000,
  livePollMs = 15_000,
  env = process.env,
  deployRepo = path.join(root, 'ref', 'coldnew.github.io'),
  pagesRepo = env.BLOG_PAGES_REPO || 'coldnew/coldnew.github.io',
  pagesRun = ghPagesRun,
}) {
  const stateFile = path.join(stateDir, 'state.json');
  const lockFile = path.join(stateDir, 'lock');
  /** @type {Promise<unknown> | null} */
  let worker = null;
  /** @type {ChildProcessByStdio<null, Readable, Readable> | null} */
  let child = null;

  /** @returns {Promise<DeployState>} */
  async function read() {
    try {
      const state = JSON.parse(await readFile(stateFile, 'utf8'));
      if (state?.version === 1) return state;
    } catch (error) {
      if (
        /** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT' &&
        !(error instanceof SyntaxError)
      )
        throw error;
    }
    return { version: 1, requested: 0, job: null, live: null };
  }
  /** @param {DeployState} state */
  async function write(state) {
    await mkdir(stateDir, { recursive: true });
    const temp = `${stateFile}.${process.pid}.${randomUUID()}.tmp`;
    await writeFile(temp, `${JSON.stringify(state, null, 2)}\n`, {
      mode: 0o600,
    });
    await rename(temp, stateFile);
  }
  // Read-modify-write steps run one at a time, so a late stage update can
  // never overwrite a job's final state with an older copy.
  /** @type {Promise<unknown>} */
  let queue = Promise.resolve();
  /** @param {(state: DeployState) => void} change */
  function update(change) {
    const next = queue.then(async () => {
      const state = await read();
      change(state);
      await write(state);
      return state;
    });
    queue = next.catch(() => {});
    return next;
  }

  async function lock() {
    await mkdir(stateDir, { recursive: true });
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const handle = await open(lockFile, 'wx', 0o600);
        await handle.writeFile(JSON.stringify({ pid: process.pid }));
        await handle.close();
        return true;
      } catch (error) {
        if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'EEXIST')
          throw error;
        let owner = null;
        try {
          owner = JSON.parse(await readFile(lockFile, 'utf8'));
        } catch {}
        if (owner && alive(owner.pid)) return false;
        await rm(lockFile, { force: true });
      }
    }
    return false;
  }
  const unlock = () => rm(lockFile, { force: true });

  async function liveEntries() {
    const data = await manifest();
    return Object.fromEntries(
      Object.entries(data.entries ?? {}).map(([id, entry]) => [
        id,
        entry.snapshot,
      ])
    );
  }

  /**
   * @param {{ id: string, stage: string }} job
   * @returns {Promise<{ code: number | null, log: string[] }>}
   */
  function runDeploy(job) {
    return new Promise((resolve) => {
      const [bin, args] = command;
      /** @type {string[]} */
      const log = [];
      /** @type {DeployStep[]} */
      const steps = [];
      /** @type {NodeJS.Timeout | null} */
      let saveTimer = null;
      const save = () => {
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = null;
        const copy = steps.map((step) => ({ ...step, log: [...step.log] }));
        return update((state) => {
          if (state.job?.id === job.id) state.job.steps = copy;
        }).catch(() => {});
      };
      /** @param {'succeeded' | 'failed'} result */
      const closeStep = (result) => {
        const open = steps.at(-1);
        if (open?.state !== 'running') return;
        open.state = result;
        open.finishedAt = new Date().toISOString();
      };
      /** @param {string} line */
      const onLine = (line) => {
        if (line.startsWith(STEP_MARK)) {
          closeStep('succeeded');
          steps.push({
            name: line.slice(STEP_MARK.length).trim(),
            state: 'running',
            startedAt: new Date().toISOString(),
            log: [],
          });
          save();
          return;
        }
        const open = steps.at(-1);
        if (open) {
          open.log.push(line);
          if (open.log.length > LOG_LINES) open.log.shift();
          saveTimer ??= setTimeout(save, SAVE_LOG_MS);
        }
      };
      // A chunk may end mid-line; keep the rest for the next chunk.
      /** @param {{ rest: string }} buffer */
      const reader = (buffer) => (/** @type {unknown} */ chunk) => {
        const lines = (buffer.rest + String(chunk)).split(/\r?\n/);
        buffer.rest = lines.pop() ?? '';
        onData(lines);
      };
      /** @param {string[]} lines */
      const onData = (lines) => {
        for (const line of lines) {
          if (!line.trim()) continue;
          onLine(line);
          log.push(line);
          if (log.length > LOG_LINES) log.shift();
          const stage = STAGES.find(([pattern]) => pattern.test(line))?.[1];
          if (stage && stage !== job.stage) {
            job.stage = stage;
            update((state) => {
              if (state.job?.id === job.id) state.job.stage = stage;
            }).catch(() => {});
          }
        }
      };
      child = spawn(bin, args, {
        cwd: root,
        env: {
          ...Object.fromEntries(
            Object.entries(env).filter(
              ([key]) =>
                ![
                  'WORKSPACE_DIR',
                  'PUBLICATION_DIR',
                  'GENERATED_CONTENT_DIR',
                  'BLOG_OUT_DIR',
                ].includes(key)
            )
          ),
          // Servers may start with a minimal PATH; deploy.sh needs rg/rsync.
          PATH: [env.PATH, '/opt/homebrew/bin', '/usr/local/bin']
            .filter(Boolean)
            .join(':'),
          BLOG_DEPLOY_ID: job.id,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
        // Its own process group: a restarted server waits for the whole
        // deploy (build and export children included), not only deploy.sh.
        detached: true,
      });
      // Read now: the child may have closed (and `child` been cleared)
      // before the state update below runs.
      const childPid = child.pid;
      update((state) => {
        if (state.job?.id === job.id) state.job.childPid = childPid;
      }).catch(() => {});
      const out = { rest: '' };
      const err = { rest: '' };
      child.stdout.on('data', reader(out));
      child.stderr.on('data', reader(err));
      child.on('error', (error) => {
        log.push(String(error.message));
        closeStep('failed');
        save().then(() => resolve({ code: -1, log }));
      });
      child.on('close', (code) => {
        child = null;
        onData([out.rest, err.rest]);
        closeStep(code === 0 ? 'succeeded' : 'failed');
        save().then(() => resolve({ code, log }));
      });
    });
  }

  /**
   * Read the Pages run for a job's commit into state; true if it failed.
   * @param {string} id
   * @param {string | undefined} commit
   */
  async function checkPages(id, commit) {
    if (!commit) return false;
    /** @type {PagesRun} */
    let pages;
    try {
      const found = await pagesRun(pagesRepo, commit);
      pages = {
        checkedAt: new Date().toISOString(),
        ...(found ?? { status: 'not-started' }),
      };
    } catch (error) {
      pages = {
        checkedAt: new Date().toISOString(),
        error: `無法讀取 GitHub Pages 狀態：${/** @type {Error} */ (error)?.message ?? error}`,
      };
    }
    await update((state) => {
      if (state.job?.id === id) state.job.pages = pages;
    });
    return (
      pages.status === 'completed' &&
      !['success', 'skipped'].includes(String(pages.conclusion))
    );
  }

  /**
   * @param {string} id
   * @param {string} [commit] the pushed deploy-repo commit
   * @returns {Promise<boolean | 'pages-failed'>}
   */
  async function waitLive(id, commit) {
    const until = Date.now() + liveTimeoutMs;
    while (Date.now() < until) {
      if (await checkPages(id, commit)) return 'pages-failed';
      try {
        const response = await fetchImpl(
          `${siteUrl.replace(/\/$/, '')}/build-info.json?deploy=${id}`,
          { cache: 'no-store', headers: { 'Cache-Control': 'no-cache' } }
        );
        if (response.ok && (await response.json()).deployId === id) return true;
      } catch {}
      await delay(livePollMs);
    }
    return false;
  }

  async function runOnce() {
    const id = randomUUID();
    const entries = await liveEntries();
    let requested = 0;
    const job = { id, stage: 'building' };
    await update((state) => {
      requested = state.requested;
      state.job = {
        id,
        state: 'running',
        stage: 'building',
        request: requested,
        entries,
        startedAt: new Date().toISOString(),
        pid: process.pid,
      };
    });
    const { code, log } = await runDeploy(job);
    if (code !== 0) {
      await update((state) => {
        // This run wrote `state.job` above and holds the lock.
        state.job = {
          .../** @type {DeployJob} */ (state.job),
          state: 'failed',
          stage: job.stage,
          finishedAt: new Date().toISOString(),
          error: `部署指令失敗（代碼 ${code}）`,
          log,
        };
      });
      return false;
    }
    const commit = await run(
      'git',
      ['-C', deployRepo, 'rev-parse', 'HEAD'],
      env
    )
      .then((out) => out.trim())
      .catch(() => '');
    // The source this build came from, as the build itself recorded it.
    const info = await readFile(
      path.join(deployRepo, 'build-info.json'),
      'utf8'
    )
      .then((text) => JSON.parse(text))
      .catch(() => null);
    await update((state) => {
      state.job = {
        .../** @type {DeployJob} */ (state.job),
        stage: 'waiting-live',
        log,
        ...(commit ? { commit } : {}),
        ...(info?.deployId === id
          ? {
              source: {
                commit: info.commit ?? null,
                dirty: info.dirty ?? null,
              },
            }
          : {}),
        steps: [
          ...(state.job?.steps ?? []),
          {
            name: PAGES_STEP,
            state: 'running',
            startedAt: new Date().toISOString(),
            log: [],
          },
        ],
      };
    });
    const result = await waitLive(id, commit);
    const live = result === true;
    await update((state) => {
      state.job = {
        .../** @type {DeployJob} */ (state.job),
        state: live ? 'succeeded' : 'failed',
        stage: live ? 'live' : 'waiting-live',
        finishedAt: new Date().toISOString(),
        ...(live
          ? {}
          : {
              error:
                result === 'pages-failed'
                  ? '已推送到 GitHub，但 GitHub Pages 建置失敗；請開啟 Pages 記錄查看原因。'
                  : '已推送到 GitHub，但網站在時限內仍未提供這次的版本；GitHub Pages 可能仍在建置。可稍後重試確認。',
            }),
      };
      const finishedAt = state.job.finishedAt ?? '';
      for (const step of state.job.steps ?? [])
        if (step.state === 'running')
          Object.assign(step, {
            state: live ? 'succeeded' : 'failed',
            finishedAt,
          });
      if (live) {
        state.lastDurationMs =
          Date.parse(finishedAt) - Date.parse(state.job.startedAt);
        // Estimates for the next deploy's steps.
        state.lastSteps = (state.job.steps ?? []).map((step) => ({
          name: step.name,
          durationMs:
            Date.parse(step.finishedAt ?? finishedAt) -
            Date.parse(step.startedAt),
        }));
      }
      if (live)
        state.live = {
          deployId: id,
          entries,
          at: state.job.finishedAt,
        };
    });
    return live;
  }

  async function loop() {
    if (!(await lock())) return;
    try {
      // A job left running by a stopped process is redone: deploy.sh is
      // idempotent (rebuild, exact sync, commit only when changed).
      const stale = await read();
      if (stale.job?.state === 'running' && stale.job.pid !== process.pid) {
        while (aliveGroup(stale.job.childPid) || alive(stale.job.childPid))
          await delay(2000);
        await update((state) => {
          state.requested = Math.max(
            state.requested,
            (state.job?.request ?? 0) + 1
          );
        });
      }
      for (;;) {
        const state = await read();
        const done = state.job?.state === 'succeeded' ? state.job.request : 0;
        const attempted = state.job?.request ?? 0;
        if (state.requested <= done) break;
        // A failed job is retried only by a new request.
        if (state.job?.state === 'failed' && state.requested <= attempted)
          break;
        await runOnce();
      }
    } finally {
      await unlock();
    }
  }

  function kick() {
    if (!worker)
      worker = loop()
        .catch((error) =>
          update((state) => {
            if (state.job)
              state.job = {
                ...state.job,
                state: 'failed',
                error: String(error?.message ?? error),
              };
          }).catch(() => {})
        )
        .finally(() => {
          worker = null;
        });
    return worker;
  }

  /** Ask for the current manifest to go live. Cheap; never waits for the deploy. */
  async function request() {
    await update((state) => {
      state.requested += 1;
    });
    kick();
    return status();
  }

  /**
   * Overall job plus each article's live state for the current manifest.
   * @param {string} [pageId]
   */
  async function status(pageId) {
    const state = await read();
    const job = state.job;
    const running =
      job?.state === 'running' && (job.pid === process.pid || alive(job.pid));
    const pending =
      state.requested > (job?.state === 'succeeded' ? job.request : 0);
    const view = {
      job: job && {
        id: job.id,
        commit: job.commit,
        source: job.source,
        pages: job.pages,
        steps: job.steps ?? [],
        state: running
          ? 'running'
          : job.state === 'running'
            ? 'interrupted'
            : job.state,
        stage: job.stage,
        startedAt: job.startedAt,
        finishedAt: job.finishedAt,
        error: job.error,
        log: job.state === 'failed' ? job.log : undefined,
      },
      live: state.live && { at: state.live.at, deployId: state.live.deployId },
      site: state.site ?? null,
      lastDurationMs: state.lastDurationMs ?? null,
      lastSteps: state.lastSteps ?? [],
      pending,
      siteUrl,
      // shortcut: deploy.sh pushes to master; make the branch a setting if a site ever needs another.
      target: { repo: pagesRepo, branch: 'master' },
    };
    if (pageId === undefined) return view;
    const current = (await manifest()).entries?.[pageId]?.snapshot ?? null;
    const online = state.live
      ? (state.live.entries[pageId] ?? null)
      : undefined;
    const page = pageState(state, view, running, pageId, current, online);
    return { ...view, page, online, current };
  }

  /**
   * One article's live state.
   * @param {any} state
   * @param {{ job: any }} view
   * @param {boolean} running
   * @param {string} pageId
   * @param {string | null} current
   * @param {string | null | undefined} online
   */
  function pageState(state, view, running, pageId, current, online) {
    const job = state.job;
    if (online === undefined) return current ? 'unknown' : 'private';
    if (online === current) return current ? 'live' : 'private';
    if (running && (job.entries?.[pageId] ?? null) === current)
      return 'deploying';
    if (job?.state === 'failed' || view.job?.state === 'interrupted')
      return 'failed';
    return 'pending';
  }

  /** Live state of every article in the current manifest, by page id. */
  async function pages() {
    const state = await read();
    const job = state.job;
    const running =
      job?.state === 'running' && (job.pid === process.pid || alive(job.pid));
    const view = {
      job: job && {
        state: running
          ? 'running'
          : job.state === 'running'
            ? 'interrupted'
            : job.state,
      },
    };
    const entries = (await manifest()).entries ?? {};
    /** @type {Record<string, string>} */
    const result = {};
    for (const [pageId, entry] of Object.entries(entries)) {
      const current = entry?.snapshot ?? null;
      const online = state.live
        ? (state.live.entries[pageId] ?? null)
        : undefined;
      result[pageId] = pageState(state, view, running, pageId, current, online);
    }
    return result;
  }

  /**
   * Ask the site which build it serves now. A job that pushed but timed out
   * waiting becomes live once the site serves it; a build this server did
   * not deploy is only recorded, since its article versions are unknown.
   */
  async function check() {
    const checkedAt = new Date().toISOString();
    /** @type {SiteCheck} */
    let site;
    try {
      const response = await fetchImpl(
        `${siteUrl.replace(/\/$/, '')}/build-info.json?check=${Date.now()}`,
        { cache: 'no-store', headers: { 'Cache-Control': 'no-cache' } }
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const info = await response.json();
      site = {
        checkedAt,
        deployId: typeof info?.deployId === 'string' ? info.deployId : '',
        commit: typeof info?.commit === 'string' ? info.commit : '',
        builtAt: typeof info?.builtAt === 'string' ? info.builtAt : '',
      };
    } catch (error) {
      site = {
        checkedAt,
        error: `無法讀取網站的 build-info.json：${/** @type {Error} */ (error)?.message ?? error}`,
      };
    }
    const last = (await read()).job;
    if (last?.commit && last.state !== 'running')
      await checkPages(last.id, last.commit);
    await update((state) => {
      state.site = site;
      const job = state.job;
      if (
        site.deployId &&
        job?.id === site.deployId &&
        job.state === 'failed' &&
        job.stage === 'waiting-live'
      ) {
        const { error: _error, ...rest } = job;
        state.job = { ...rest, state: 'succeeded', stage: 'live' };
        state.live = { deployId: job.id, entries: job.entries, at: checkedAt };
      }
    });
    return status();
  }

  return {
    request,
    status,
    check,
    pages,
    retry: request,
    /** Resume a deploy a stopped server left unfinished. */
    resume: async () => {
      const state = await read();
      if (
        state.job?.state === 'running' ||
        state.requested > (state.job?.request ?? 0)
      )
        kick();
    },
    idle: () => worker ?? Promise.resolve(),
  };
}
