// @ts-check
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { isIP } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { ContentError } from './content/content-errors.mjs';
import { workspaceDir } from './workspace/workspace-paths.mjs';

/**
 * Read-only access to Git repositories for the AI agent (AI13a).
 *
 * Local repositories must live inside one of the folders allowed in the AI
 * settings (real paths, so `..` and symlinks cannot escape). Remote ones are
 * https URLs, shallow-cloned without a checkout into a size- and
 * count-limited cache. Everything is read from Git objects at one commit
 * (`ls-tree`, `cat-file`), never from the working tree, and nothing in a
 * repository is executed: hooks, fsmonitor, credential helpers and
 * non-https transports are disabled for every Git command.
 */

/**
 * @typedef {{ mode: string, type: string, object: string, size: number, path: string }} RepoFile
 *   One `git ls-tree -r -l` entry.
 * @typedef {{
 *   kind: 'remote' | 'local',
 *   root: string,
 *   display: string,
 *   revision: string,
 *   origin: string,
 *   date: string,
 *   linkMode?: string,
 *   files?: RepoFile[],
 * }} Repo A repository opened for one request, pinned to one commit.
 * @typedef {{
 *   repos?: Map<string, Repo>,
 *   lastRepo?: Repo,
 *   refreshRepos?: boolean,
 *   signal?: AbortSignal,
 *   emit?: (event: { type: string, label: string }) => void,
 *   checkouts?: string[],
 * }} RepoContext The agent's per-answer state, updated here.
 * @typedef {{
 *   key: string,
 *   usedAt: number,
 *   broken?: boolean,
 *   url?: string,
 *   clonedAt?: number,
 *   bytes?: number,
 * }} CachedRepo
 */

export const DEFAULT_REPO_FOLDERS = ['~/Workspace'];
const GIT_TIMEOUT_MS = 20_000;
const GIT_OUTPUT_LIMIT = 8 * 1024 * 1024;
const TREE_ENTRY_LIMIT = 300;
const TREE_FILE_LIMIT = 50_000;
const README_LIMIT = 6000;
const MANIFEST_LIMIT = 3000;
const FILE_BYTES_LIMIT = 1024 * 1024;
const FILE_LINES_LIMIT = 400;
const FILE_CHARS_LIMIT = 40_000;
const MANIFESTS = new Set([
  'package.json',
  'Cargo.toml',
  'go.mod',
  'pyproject.toml',
  'setup.py',
  'requirements.txt',
  'Gemfile',
  'pom.xml',
  'build.gradle',
  'build.gradle.kts',
  'composer.json',
  'mix.exs',
  'Package.swift',
  'CMakeLists.txt',
  'Makefile',
  'Dockerfile',
  'docker-compose.yml',
  'deno.json',
]);

/**
 * @param {string} message
 * @param {number} [status]
 * @param {string} [code]
 */
const repoError = (message, status = 400, code = 'repo_invalid') =>
  Object.assign(new ContentError(message, status), { code });

/**
 * `~` and `~/…` become paths in `home`.
 * @param {unknown} value
 * @param {string} [home]
 */
export function expandHome(value, home = os.homedir()) {
  const text = String(value ?? '').trim();
  if (text === '~') return home;
  if (text.startsWith('~/')) return path.join(home, text.slice(2));
  return text;
}

/**
 * An absolute path shown as `~/…` when it is in `home`.
 * @param {string} value
 * @param {string} [home]
 */
export function displayPath(value, home = os.homedir()) {
  return value === home || value.startsWith(home + path.sep)
    ? `~${value.slice(home.length).split(path.sep).join('/')}`
    : value;
}

/**
 * Checks a settings list of allowed folders: absolute or `~/` paths.
 * @param {unknown} list
 */
export function checkRepoFolders(list) {
  if (!Array.isArray(list) || list.length > 20)
    throw new ContentError('允許的資料夾最多 20 個');
  return [
    ...new Set(
      list.map((item) => {
        const value = typeof item === 'string' ? item.trim() : '';
        if (
          !value ||
          value.length > 1024 ||
          value.includes('\0') ||
          !(value === '~' || value.startsWith('~/') || value.startsWith('/'))
        )
          throw new ContentError(
            `允許的資料夾必須是絕對路徑或 ~/ 路徑：${value}`
          );
        return value;
      })
    ),
  ];
}

/**
 * Real paths of the allowed folders that exist.
 * @param {string[] | null} [folders]
 * @param {string} [home]
 */
export async function allowedRoots(folders, home = os.homedir()) {
  /** @type {string[]} */
  const roots = [];
  for (const folder of folders ?? []) {
    const expanded = expandHome(folder, home);
    if (!path.isAbsolute(expanded)) continue;
    try {
      roots.push(await realpath(expanded));
    } catch {
      /* A missing folder allows nothing. */
    }
  }
  return roots;
}

/**
 * @param {string} root
 * @param {string} target
 */
const inside = (root, target) =>
  target === root ||
  target.startsWith(root === path.sep ? root : root + path.sep);

/**
 * Environment for Git: no prompts, no inherited repository overrides.
 * @param {NodeJS.ProcessEnv} [extra]
 */
function gitEnv(extra = {}) {
  /** @type {NodeJS.ProcessEnv} */
  const env = {};
  for (const [key, value] of Object.entries(process.env))
    if (!key.startsWith('GIT_') && key !== 'SSH_ASKPASS') env[key] = value;
  return {
    ...env,
    GIT_TERMINAL_PROMPT: '0',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_ASKPASS: '',
    GIT_CONFIG_NOSYSTEM: '1',
    ...extra,
  };
}

/** Options that keep Git from running anything a repository configures. */
const SAFE_CONFIG = [
  '-c',
  'core.fsmonitor=false',
  '-c',
  'core.hooksPath=/dev/null',
  '-c',
  'credential.helper=',
  '-c',
  'core.askPass=',
  '-c',
  'protocol.allow=never',
  '-c',
  'protocol.https.allow=always',
  '-c',
  'submodule.recurse=false',
  '-c',
  'log.showSignature=false',
];

/**
 * Runs Git with an argument array (never a shell), a timeout and an output
 * cap. Resolves to stdout as a Buffer; rejects with a ContentError.
 * @param {string[]} args
 * @param {{
 *   cwd?: string,
 *   timeoutMs?: number,
 *   maxBytes?: number,
 *   signal?: AbortSignal,
 *   allowFile?: boolean,
 * }} [options]
 * @returns {Promise<Buffer>}
 */
export function runGit(
  args,
  {
    cwd,
    timeoutMs = GIT_TIMEOUT_MS,
    maxBytes = GIT_OUTPUT_LIMIT,
    signal,
    allowFile = false,
  } = {}
) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'git',
      [
        '--no-pager',
        ...SAFE_CONFIG,
        ...(allowFile ? ['-c', 'protocol.file.allow=always'] : []),
        ...args,
      ],
      { cwd, env: gitEnv(), stdio: ['ignore', 'pipe', 'pipe'] }
    );
    /** @type {Buffer[]} */
    const chunks = [];
    let size = 0;
    let stderr = '';
    /** @type {Error | null} */
    let failure = null;
    /** @param {Error} error */
    const stop = (error) => {
      failure ??= error;
      child.kill('SIGKILL');
    };
    const timer = setTimeout(
      () => stop(repoError('Git 指令逾時', 504, 'repo_timeout')),
      timeoutMs
    );
    const abort = () => stop(repoError('已取消', 499, 'cancelled'));
    signal?.addEventListener('abort', abort, { once: true });
    child.stdout.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes)
        stop(repoError('Git 輸出超過上限', 413, 'repo_too_large'));
      else chunks.push(chunk);
    });
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 4000) stderr += chunk;
    });
    child.on('error', (error) =>
      stop(
        repoError(
          /** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT'
            ? '找不到 git 指令'
            : 'Git 無法執行',
          500,
          'git_missing'
        )
      )
    );
    child.on('close', (code) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (failure) reject(failure);
      else if (code !== 0)
        reject(
          Object.assign(
            repoError(
              `Git 失敗：${stderr.trim().split('\n').at(-1) ?? ''}`.slice(
                0,
                300
              ),
              400,
              'git_failed'
            ),
            { stderr }
          )
        );
      else resolve(Buffer.concat(chunks));
    });
  });
}

const PRIVATE_V4 = [
  /^0\./,
  /^10\./,
  /^127\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
];

/**
 * A remote repository address: https only, no credentials, query or
 * fragment, and not a loopback, link-local or private address.
 * @param {unknown} input
 */
export function validateRemoteUrl(input) {
  const text = String(input ?? '').trim();
  if (text.length > 500) throw repoError('Git 網址過長');
  // URL() would quietly resolve dot segments; refuse them as written.
  if (/\/\.\.?(?:[/?#]|$)|%2e/i.test(text)) throw repoError('Git 網址路徑無效');
  let url;
  try {
    url = new URL(text);
  } catch {
    throw repoError('Git 網址無效');
  }
  if (url.protocol !== 'https:')
    throw repoError('遠端 repository 只接受 https:// Git 網址');
  if (url.username || url.password || url.search || url.hash)
    throw repoError('Git 網址不可包含帳密、查詢參數或 #');
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const literal = isIP(host);
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    (literal === 4 && PRIVATE_V4.some((pattern) => pattern.test(host))) ||
    (literal === 6 &&
      (host === '::1' ||
        host === '::' ||
        /^f[cd]/.test(host) ||
        /^fe[89ab]/.test(host) ||
        host.startsWith('::ffff:'))) ||
    (!literal && !host.includes('.'))
  )
    throw repoError('不允許本機或內網位址的 Git 網址');
  const pathname = url.pathname.replace(/\/+$/, '');
  if (
    !/^(\/[A-Za-z0-9._~-]+)+$/.test(pathname) ||
    pathname.split('/').some((part) => part === '.' || part === '..')
  )
    throw repoError('Git 網址路徑無效');
  return `https://${url.host.toLowerCase()}${pathname}`;
}

/**
 * Origin URL without userinfo; '' when it is not https or SSH.
 * @param {unknown} value
 */
export function cleanOrigin(value) {
  const text = String(value ?? '').trim();
  if (/^git@[\w.-]+:[\w./~-]+$/.test(text)) return text;
  try {
    const url = new URL(text);
    if (!['https:', 'http:', 'ssh:'].includes(url.protocol)) return '';
    url.username = '';
    url.password = '';
    if (url.search || url.hash) return '';
    return url.href.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

/**
 * web links only for a public https origin of a known forge.
 * @param {string} origin
 */
function linkMode(origin) {
  try {
    const host = new URL(origin).hostname;
    if (
      origin.startsWith('https://') &&
      ['github.com', 'gitlab.com', 'gitee.com'].includes(host)
    )
      return 'web';
  } catch {}
  return 'local-only';
}

/**
 * Resolves a local repository: inside an allowed folder after following
 * symlinks, and its top level must be inside one too.
 * The notes workspace is never a repository AI may read: its Git history
 * holds every workspace, private and 理財 included.
 * @param {unknown} input
 * @param {{ folders?: string[], home?: string, denied?: string[] }} [options]
 */
export async function resolveLocalRepo(
  input,
  { folders, home, denied = [workspaceDir()] } = {}
) {
  const homeDir = home ?? os.homedir();
  const expanded = expandHome(input, homeDir);
  if (!path.isAbsolute(expanded) || expanded.includes('\0'))
    throw repoError('本機 repository 需要絕對路徑或 ~/ 路徑');
  const roots = await allowedRoots(folders ?? DEFAULT_REPO_FOLDERS, homeDir);
  if (!roots.length)
    throw repoError('AI 設定中沒有可用的允許資料夾', 403, 'repo_forbidden');
  let real;
  try {
    real = await realpath(expanded);
  } catch {
    throw repoError(`找不到這個資料夾：${input}`, 404, 'repo_missing');
  }
  /** @param {string} target */
  const allowed = (target) => roots.some((root) => inside(root, target));
  if (!allowed(real))
    throw repoError(
      `${input} 不在 AI 設定允許的資料夾內`,
      403,
      'repo_forbidden'
    );
  let top;
  try {
    top = (await runGit(['rev-parse', '--show-toplevel'], { cwd: real }))
      .toString('utf8')
      .trim();
  } catch {
    throw repoError(`${input} 不是 Git repository`, 400, 'repo_not_git');
  }
  const root = await realpath(top);
  if (!allowed(root))
    throw repoError(
      'repository 根目錄不在允許的資料夾內',
      403,
      'repo_forbidden'
    );
  for (const entry of denied) {
    const blocked = await realpath(entry).catch(() => path.resolve(entry));
    if (inside(blocked, root) || inside(blocked, real))
      throw repoError(
        '筆記工作區不能當作 repository 讀取',
        403,
        'repo_forbidden'
      );
  }
  return root;
}

/**
 * The commit and identity a diagram is pinned to.
 * @param {string} root
 * @param {{ allowFile?: boolean }} [options]
 */
async function identity(root, { allowFile } = {}) {
  let revision;
  try {
    revision = (
      await runGit(['rev-parse', '--verify', 'HEAD^{commit}'], {
        cwd: root,
        allowFile,
      })
    )
      .toString('utf8')
      .trim();
  } catch {
    throw repoError('這個 repository 還沒有任何 commit', 400, 'repo_empty');
  }
  let origin = '';
  try {
    origin = cleanOrigin(
      (await runGit(['remote', 'get-url', 'origin'], { cwd: root }))
        .toString('utf8')
        .trim()
    );
  } catch {
    /* No origin: the diagram cannot cite verified sources. */
  }
  const date = (
    await runGit(['show', '-s', '--format=%cI', revision], { cwd: root })
  )
    .toString('utf8')
    .trim();
  return { revision, origin, date };
}

/** @param {string} folder @returns {Promise<number>} */
async function folderSize(folder) {
  let total = 0;
  let entries;
  try {
    entries = await readdir(folder, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) total += await folderSize(full);
    else if (entry.isFile()) total += (await stat(full)).size;
  }
  return total;
}

/**
 * Shallow clones of remote repositories, reused while fresh and removed
 * least recently used first. Clones have no working tree.
 * @param {{
 *   dir: string,
 *   maxRepos?: number,
 *   maxBytes?: number,
 *   timeoutMs?: number,
 *   freshMs?: number,
 *   allowFile?: boolean,
 *   now?: () => number,
 * }} options
 */
export function createRepoCache({
  dir,
  maxRepos = 5,
  maxBytes = 200 * 1024 * 1024,
  timeoutMs = 120_000,
  freshMs = 10 * 60 * 1000,
  allowFile = false,
  now = () => Date.now(),
}) {
  /** @type {Map<string, Promise<string>>} */
  const pending = new Map();
  /** @param {string} url */
  const keyOf = (url) =>
    createHash('sha256')
      .update(url.toLowerCase().replace(/\.git$/, ''))
      .digest('hex')
      .slice(0, 24);
  async function list() {
    /** @type {string[]} */
    let names = [];
    try {
      names = await readdir(dir);
    } catch {
      return [];
    }
    /** @type {CachedRepo[]} */
    const items = [];
    for (const name of names) {
      if (!/^[a-f0-9]{24}$/.test(name)) continue;
      try {
        const meta = JSON.parse(
          await readFile(path.join(dir, name, 'meta.json'), 'utf8')
        );
        items.push({ key: name, ...meta });
      } catch {
        /* Unfinished clone: removed by the next eviction. */
        items.push({ key: name, usedAt: 0, broken: true });
      }
    }
    return items;
  }
  /** @param {string} keep */
  async function evict(keep) {
    const items = (await list()).sort((a, b) => b.usedAt - a.usedAt);
    let kept = 0;
    for (const item of items) {
      if (item.key === keep) continue;
      if (!item.broken && kept < maxRepos - 1) {
        kept++;
        continue;
      }
      await rm(path.join(dir, item.key), { recursive: true, force: true });
    }
  }
  /**
   * @param {string} url
   * @param {string} key
   * @param {AbortSignal} [signal]
   */
  async function clone(url, key, signal) {
    const target = path.join(dir, key);
    const temporary = path.join(dir, `.${key}.${randomUUID()}.tmp`);
    await mkdir(dir, { recursive: true });
    const repo = path.join(temporary, 'repo');
    await mkdir(temporary);
    let tooLarge = false;
    const controller = new AbortController();
    const relay = () => controller.abort();
    signal?.addEventListener('abort', relay, { once: true });
    const watch = setInterval(async () => {
      if ((await folderSize(temporary)) > maxBytes) {
        tooLarge = true;
        controller.abort();
      }
    }, 250);
    try {
      await runGit(
        [
          'clone',
          '--quiet',
          '--depth',
          '1',
          '--single-branch',
          '--no-tags',
          '--no-checkout',
          '--no-recurse-submodules',
          '--template=',
          '--',
          url,
          repo,
        ],
        { timeoutMs, signal: controller.signal, allowFile }
      );
      if ((await folderSize(temporary)) > maxBytes) tooLarge = true;
      if (tooLarge) throw new Error('too large');
    } catch (error) {
      await rm(temporary, { recursive: true, force: true });
      if (tooLarge)
        throw repoError(
          `repository 超過 ${Math.round(maxBytes / 1024 / 1024)} MB 上限`,
          413,
          'repo_too_large'
        );
      if (signal?.aborted) throw repoError('已取消', 499, 'cancelled');
      if (
        /** @type {{ code?: string } | undefined} */ (error)?.code ===
        'repo_timeout'
      )
        throw repoError('下載 repository 逾時', 504, 'repo_timeout');
      throw repoError(
        '無法下載這個 repository，請確認網址為公開的 https Git 網址',
        502,
        'repo_clone_failed'
      );
    } finally {
      clearInterval(watch);
      signal?.removeEventListener('abort', relay);
    }
    const bytes = await folderSize(temporary);
    await writeFile(
      path.join(temporary, 'meta.json'),
      `${JSON.stringify({ url, clonedAt: now(), usedAt: now(), bytes })}\n`
    );
    await rm(target, { recursive: true, force: true });
    await rename(temporary, target);
    await evict(key);
    return path.join(target, 'repo');
  }
  /**
   * A clone of `url` (already validated), fresh unless reused recently.
   * @param {string} url
   * @param {{ refresh?: boolean, signal?: AbortSignal }} [options]
   */
  async function get(url, { refresh = false, signal } = {}) {
    const key = keyOf(url);
    const running = pending.get(key);
    if (running) return running;
    const task = (async () => {
      const metaFile = path.join(dir, key, 'meta.json');
      try {
        const meta = JSON.parse(await readFile(metaFile, 'utf8'));
        if (!refresh && meta.url === url && now() - meta.clonedAt < freshMs) {
          await writeFile(
            metaFile,
            `${JSON.stringify({ ...meta, usedAt: now() })}\n`
          );
          return path.join(dir, key, 'repo');
        }
      } catch {
        /* Not cached yet. */
      }
      return clone(url, key, signal);
    })();
    pending.set(key, task);
    try {
      return await task;
    } finally {
      pending.delete(key);
    }
  }
  async function info() {
    const items = (await list()).filter((item) => !item.broken);
    return {
      count: items.length,
      bytes: items.reduce((sum, item) => sum + (item.bytes ?? 0), 0),
      repos: items.map((item) => ({ url: item.url, clonedAt: item.clonedAt })),
    };
  }
  async function clear() {
    await rm(dir, { recursive: true, force: true });
    return info();
  }
  return { get, info, clear, allowFile };
}

/**
 * A repository path from the model: relative, no `..`, no NUL.
 * @param {unknown} value
 */
export function checkRepoPath(value) {
  const text = String(value ?? '')
    .trim()
    .replace(/^\.\//, '')
    .replace(/\/+$/, '');
  if (
    text.length > 500 ||
    text.includes('\0') ||
    text.startsWith('/') ||
    text.split('/').some((part) => part === '..' || part === '.')
  )
    throw repoError('檔案路徑必須是 repository 內的相對路徑');
  return text;
}

/**
 * Parses `git ls-tree -r -l -z` output.
 * @param {Buffer} buffer
 */
export function parseTree(buffer) {
  /** @type {RepoFile[]} */
  const files = [];
  for (const record of buffer.toString('utf8').split('\0')) {
    if (!record) continue;
    const tab = record.indexOf('\t');
    const [mode, type, object, size] = record.slice(0, tab).split(/\s+/);
    files.push({
      mode,
      type,
      object,
      size: Number(size) || 0,
      path: record.slice(tab + 1),
    });
  }
  return files;
}

/**
 * A compact tree: files and folders to `depth`, deeper folders counted.
 * @param {RepoFile[]} files
 * @param {{ prefix?: string, depth?: number }} [options]
 */
export function summarizeTree(files, { prefix = '', depth = 3 } = {}) {
  const base = prefix ? `${prefix}/` : '';
  /** @type {Map<string, number>} */
  const counts = new Map();
  /** @type {string[]} */
  const entries = [];
  for (const file of files) {
    if (!file.path.startsWith(base)) continue;
    const parts = file.path.slice(base.length).split('/');
    if (parts.length <= depth) {
      entries.push(
        `${base}${parts.join('/')}${file.type === 'commit' ? ' (submodule)' : ''}`
      );
    }
    if (parts.length > depth) {
      const folder = `${base}${parts.slice(0, depth).join('/')}/`;
      counts.set(folder, (counts.get(folder) ?? 0) + 1);
    }
  }
  for (const [folder, count] of counts)
    entries.push(`${folder} (${count} 個檔案未展開)`);
  entries.sort();
  return {
    entries: entries.slice(0, TREE_ENTRY_LIMIT),
    truncated: entries.length > TREE_ENTRY_LIMIT,
  };
}

/**
 * @param {string} name
 * @param {string} description
 * @param {Record<string, unknown>} properties
 * @param {string[]} required
 */
const definition = (name, description, properties, required) => ({
  type: 'function',
  function: {
    name,
    description,
    parameters: { type: 'object', properties, required },
  },
});

export const REPO_TOOLS = [
  definition(
    'clone_repo',
    'Clone a public HTTPS Git repository into this answer’s temporary workspace, check out its files, and return its commit and summary. The checkout is removed when this answer ends; use inspect_repo/read_repo_file to examine it. Do not claim to have run its code.',
    { repo: { type: 'string', description: 'Public HTTPS Git URL' } },
    ['repo']
  ),
  definition(
    'inspect_repo',
    'Inspect a Git repository (a local path such as ~/Workspace/app, or an https Git URL) at its current HEAD: file tree, README, manifests and recent commits. Read-only.',
    {
      repo: { type: 'string', description: 'Local path or https Git URL' },
      path: {
        type: 'string',
        description: 'Optional sub-folder to list (default: the root)',
      },
      depth: {
        type: 'integer',
        description: 'Folder depth to list, 1–6 (default 3)',
      },
    },
    ['repo']
  ),
  definition(
    'read_repo_file',
    'Read a text file of a repository at the same commit as inspect_repo, with line numbers (at most 400 lines per call). Use the line numbers for diagram sources.',
    {
      repo: { type: 'string' },
      path: { type: 'string', description: 'Path relative to the repo root' },
      start_line: { type: 'integer' },
      end_line: { type: 'integer' },
    },
    ['repo', 'path']
  ),
];

/**
 * @param {object} options
 * @param {() => Promise<{ repoFolders?: string[], repoRemote?: boolean }>} options.settings
 * @param {ReturnType<typeof createRepoCache>} options.cache
 * @param {string} [options.home]
 * @param {string[]} [options.denied] folders AI may never read as a repository
 */
export function createRepoTools({
  settings,
  cache,
  home = os.homedir(),
  denied = [workspaceDir()],
}) {
  /** @param {Record<string, any>} args @param {RepoContext} context */
  async function cloneCheckout(args, context) {
    const current = await settings();
    if (current.repoRemote === false)
      throw repoError(
        '遠端 repository 已在 AI 設定中停用',
        403,
        'repo_remote_disabled'
      );
    const raw = String(args.repo ?? '').trim();
    const url =
      cache.allowFile && raw.startsWith('file://')
        ? raw
        : validateRemoteUrl(raw);
    context.signal?.throwIfAborted();
    const known = context.repos?.get(url);
    if (
      known?.root &&
      context.checkouts?.some((dir) =>
        known.root.startsWith(`${dir}${path.sep}`)
      )
    )
      return {
        ...(await inspect({ repo: url }, context)),
        checkout: 'temporary',
        alreadyCloned: true,
      };
    const dir = await mkdtemp(path.join(os.tmpdir(), 'notes-agent-repo-'));
    const root = path.join(dir, 'repo');
    const controller = new AbortController();
    const cancel = () => controller.abort();
    context.signal?.addEventListener('abort', cancel, { once: true });
    let oversized = false;
    const sizeTimer = setInterval(() => {
      void folderSize(dir).then((bytes) => {
        if (bytes > 200 * 1024 * 1024) {
          oversized = true;
          controller.abort();
        }
      });
    }, 250);
    try {
      context.emit?.({ type: 'status', label: '複製 repository 到暫存目錄…' });
      await runGit(
        [
          'clone',
          '--quiet',
          '--depth',
          '1',
          '--single-branch',
          '--no-tags',
          '--no-recurse-submodules',
          '--template=',
          '--',
          url,
          root,
        ],
        {
          timeoutMs: 120_000,
          signal: controller.signal,
          allowFile: cache.allowFile,
        }
      );
      if (oversized || (await folderSize(dir)) > 200 * 1024 * 1024)
        throw repoError(
          'repository checkout 超過 200 MB 上限',
          413,
          'repo_too_large'
        );
      /** @type {Repo} */
      const repo = {
        kind: 'remote',
        root,
        display: url,
        ...(await identity(root)),
        origin: url,
      };
      context.repos ??= new Map();
      context.repos.set(url, repo);
      context.lastRepo = repo;
      context.checkouts ??= [];
      context.checkouts.push(dir);
      return {
        ...(await inspect({ repo: url }, context)),
        checkout: 'temporary',
      };
    } catch (error) {
      await rm(dir, { recursive: true, force: true });
      context.checkouts = context.checkouts?.filter((item) => item !== dir);
      context.repos?.delete(url);
      if (oversized)
        throw repoError(
          'repository checkout 超過 200 MB 上限',
          413,
          'repo_too_large'
        );
      throw error;
    } finally {
      clearInterval(sizeTimer);
      context.signal?.removeEventListener('abort', cancel);
    }
  }
  /** @param {RepoContext} context */
  async function cleanup(context) {
    await Promise.all(
      (context.checkouts ?? []).map((dir) =>
        rm(dir, { recursive: true, force: true })
      )
    );
    context.checkouts = [];
  }
  /**
   * One resolved repository per request, pinned to one commit.
   * @param {unknown} input
   * @param {RepoContext} context
   * @param {{ refresh?: boolean }} [options]
   * @returns {Promise<Repo>}
   */
  async function open(input, context, { refresh = false } = {}) {
    const raw = String(input ?? '').trim();
    if (!raw) throw repoError('需要 repository 路徑或 https 網址');
    context.repos ??= new Map();
    const known = context.repos.get(raw);
    if (known) return known;
    const current = await settings();
    /** @type {Repo} */
    let repo;
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith('git@')) {
      if (current.repoRemote === false)
        throw repoError(
          '遠端 repository 已在 AI 設定中停用',
          403,
          'repo_remote_disabled'
        );
      const url =
        cache.allowFile && raw.startsWith('file://')
          ? raw
          : validateRemoteUrl(raw);
      context.emit?.({ type: 'status', label: '下載 repository 中…' });
      const root = await cache.get(url, {
        refresh: refresh || context.refreshRepos === true,
        signal: context.signal,
      });
      const found = await identity(root, { allowFile: cache.allowFile });
      repo = {
        kind: 'remote',
        root,
        display: url,
        ...found,
        origin: url.startsWith('https://') ? url : found.origin,
      };
    } else {
      const root = await resolveLocalRepo(raw, {
        folders: current.repoFolders ?? DEFAULT_REPO_FOLDERS,
        home,
        denied,
      });
      const realHome = await realpath(home).catch(() => home);
      repo = {
        kind: 'local',
        root,
        display: displayPath(root, realHome),
        ...(await identity(root)),
      };
    }
    repo.linkMode = repo.origin ? linkMode(repo.origin) : '';
    context.repos.set(raw, repo);
    context.repos.set(repo.display, repo);
    context.lastRepo = repo;
    return repo;
  }
  /** @param {Repo} repo */
  async function tree(repo) {
    repo.files ??= parseTree(
      await runGit(
        ['ls-tree', '-r', '-l', '-z', '--full-tree', repo.revision],
        { cwd: repo.root }
      )
    ).slice(0, TREE_FILE_LIMIT);
    return repo.files;
  }
  /**
   * @param {Repo} repo
   * @param {RepoFile} file
   * @param {number} limit
   */
  async function blob(repo, file, limit) {
    if (file.type !== 'blob' || file.mode === '120000')
      throw repoError('只能讀取一般檔案（不含 symlink 與 submodule）');
    if (file.size > limit) throw repoError('檔案過大，無法讀取', 413);
    const bytes = await runGit(['cat-file', 'blob', file.object], {
      cwd: repo.root,
      maxBytes: limit + 1,
    });
    if (bytes.includes(0)) throw repoError('這是二進位檔，無法讀取');
    return bytes.toString('utf8');
  }
  /**
   * @param {Record<string, any>} args the model's tool arguments
   * @param {RepoContext} context
   */
  async function inspect(args, context) {
    const repo = await open(args.repo, context);
    const files = await tree(repo);
    const prefix = args.path ? checkRepoPath(args.path) : '';
    const depth = Math.min(6, Math.max(1, Math.floor(Number(args.depth) || 3)));
    const listing = summarizeTree(files, { prefix, depth });
    const atRoot = files.filter((file) => !file.path.includes('/'));
    const readme = atRoot.find((file) => /^readme(\.|$)/i.test(file.path));
    /** @type {Record<string, string>} */
    const manifests = {};
    for (const file of atRoot
      .filter((item) => MANIFESTS.has(item.path))
      .slice(0, 5)) {
      try {
        manifests[file.path] = (await blob(repo, file, FILE_BYTES_LIMIT)).slice(
          0,
          MANIFEST_LIMIT
        );
      } catch {
        /* Unreadable manifest: listed in the tree only. */
      }
    }
    /** @type {string[]} */
    let commits = [];
    try {
      commits = (
        await runGit(
          [
            'log',
            '-n',
            '10',
            '--format=%h %ad %s',
            '--date=short',
            repo.revision,
          ],
          { cwd: repo.root }
        )
      )
        .toString('utf8')
        .trim()
        .split('\n')
        .filter(Boolean);
    } catch {
      /* Shallow history may have only one commit. */
    }
    return {
      repo: repo.display,
      kind: repo.kind,
      revision: repo.revision,
      date: repo.date,
      origin: repo.origin || null,
      files: files.length,
      tree: listing.entries,
      ...(listing.truncated ? { treeTruncated: true } : {}),
      ...(readme
        ? {
            readme: (
              await blob(repo, readme, FILE_BYTES_LIMIT).catch(() => '')
            ).slice(0, README_LIMIT),
          }
        : {}),
      manifests,
      recentCommits: commits,
    };
  }
  /**
   * @param {Record<string, any>} args the model's tool arguments
   * @param {RepoContext} context
   */
  async function readRepoFile(args, context) {
    const repo = await open(args.repo, context);
    const wanted = checkRepoPath(args.path);
    const file = (await tree(repo)).find((item) => item.path === wanted);
    if (!file) throw repoError(`repository 中沒有 ${wanted}`, 404);
    const lines = (await blob(repo, file, FILE_BYTES_LIMIT)).split('\n');
    if (lines.at(-1) === '') lines.pop();
    const start = Math.max(1, Math.floor(Number(args.start_line) || 1));
    const end = Math.min(
      lines.length,
      Math.max(
        start,
        Math.floor(Number(args.end_line) || start + FILE_LINES_LIMIT - 1)
      ),
      start + FILE_LINES_LIMIT - 1
    );
    let text = '';
    let last = start - 1;
    for (let line = start; line <= end; line++) {
      const next = `${line}| ${lines[line - 1]}\n`;
      if (text.length + next.length > FILE_CHARS_LIMIT) break;
      text += next;
      last = line;
    }
    return {
      path: wanted,
      revision: repo.revision,
      totalLines: lines.length,
      start_line: start,
      end_line: last,
      text,
      ...(last < lines.length ? { next_line: last + 1 } : {}),
    };
  }
  /**
   * @param {string} name
   * @param {Record<string, any>} args the model's tool arguments
   * @param {RepoContext} context
   */
  async function run(name, args, context) {
    try {
      if (name === 'clone_repo') return await cloneCheckout(args, context);
      if (name === 'inspect_repo') return await inspect(args, context);
      if (name === 'read_repo_file') return await readRepoFile(args, context);
    } catch (error) {
      if (error instanceof ContentError)
        return { error: error.message, code: error.code };
      throw error;
    }
    return { error: `未知工具 ${name}` };
  }
  return { definitions: REPO_TOOLS, run, open, cleanup };
}
