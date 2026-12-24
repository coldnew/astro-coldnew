// @ts-check
import { spawn } from 'node:child_process';
import {
  mkdtemp,
  readFile,
  realpath,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expandHome } from '../repo-access.mjs';

/**
 * Runs the archify skill's CLI (AI13b): `validate` then `deliver` on a
 * candidate in a private temporary folder, with a timeout and output caps,
 * and turns its diagnostics into short, classified errors the AI can fix.
 * archify itself is never modified, and its update check is turned off.
 */

export const ARCHIFY_TYPES = [
  'architecture',
  'workflow',
  'sequence',
  'dataflow',
  'lifecycle',
  'erd',
  'tree',
  'class',
  'timeline',
  'waterfall',
];
/** @type {Record<string, string>} */
const EXAMPLES = {
  architecture: 'web-app.architecture.json',
  workflow: 'agent-tool-call.workflow.json',
  sequence: 'cache-miss-request.sequence.json',
  dataflow: 'product-analytics.dataflow.json',
  lifecycle: 'deployment-release.lifecycle.json',
  erd: 'orders.erd.json',
  tree: 'payment-platform.tree.json',
  class: 'payments.class.json',
  timeline: 'payment-incident.timeline.json',
  waterfall: 'checkout-request.waterfall.json',
};
/** @type {Record<string, string>} */
const TYPE_HINTS = {
  architecture:
    'Prefer "layout": {"mode":"grid","cols":3-5} with integer row/col on every component instead of pos/size; give connections short labels (verbs or protocols).',
  tree: 'Every node except the root needs "parent"; use it for folder/module structure.',
};
const CANDIDATE_LIMIT = 200_000;
const STDOUT_LIMIT = 2 * 1024 * 1024;
export const HTML_LIMIT = 5 * 1024 * 1024;
const TIMEOUT_MS = 60_000;

/** archify's folder: the setting, else ~/.claude/skills or ~/.agents/skills. */
export async function detectArchify(override = '', home = os.homedir()) {
  const candidates = override
    ? [{ dir: expandHome(override, home), source: 'setting' }]
    : [
        { dir: path.join(home, '.claude/skills/archify'), source: 'auto' },
        { dir: path.join(home, '.agents/skills/archify'), source: 'auto' },
      ];
  for (const { dir, source } of candidates) {
    if (!path.isAbsolute(dir)) continue;
    try {
      const real = await realpath(dir);
      const bin = path.join(real, 'bin', 'archify.mjs');
      if (!(await stat(bin)).isFile()) continue;
      let version = '';
      try {
        version = JSON.parse(
          await readFile(path.join(real, 'package.json'), 'utf8')
        ).version;
      } catch {}
      return { found: true, path: real, bin, version, source };
    } catch {
      /* Not here. */
    }
  }
  return { found: false };
}

/**
 * @typedef {{
 *   code: number | null,
 *   stdout: string,
 *   timedOut: boolean,
 *   tooLarge: boolean,
 *   failed: string,
 *   aborted: boolean,
 * }} ArchifyRun
 * @typedef {{ code: string, category: string, message: string, fixes?: string[] }} DiagnosticError
 * @typedef {{ origin?: string, revision?: string, linkMode?: string, root?: string }} ArchifyRepo
 *   The repository a diagram cites, as repo tools open it.
 */

/**
 * One archify command. Resolves `{ code, stdout, timedOut, tooLarge }`;
 * the process gets an argument array and never a shell.
 * @param {string} bin
 * @param {string[]} args
 * @param {{ cwd?: string, timeoutMs?: number, maxBytes?: number, signal?: AbortSignal }} [options]
 * @returns {Promise<ArchifyRun>}
 */
export function runArchify(
  bin,
  args,
  { cwd, timeoutMs = TIMEOUT_MS, maxBytes = STDOUT_LIMIT, signal } = {}
) {
  return new Promise((resolve) => {
    /** @type {NodeJS.ProcessEnv} */
    const env = {};
    for (const [key, value] of Object.entries(process.env))
      if (!key.startsWith('GIT_') && !key.startsWith('ARCHIFY_'))
        env[key] = value;
    const child = spawn(process.execPath, [bin, ...args], {
      cwd,
      env: {
        ...env,
        ARCHIFY_UPDATE_CHECK_DISABLED: '1',
        GIT_TERMINAL_PROMPT: '0',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    /** @type {Buffer[]} */
    const chunks = [];
    let size = 0;
    let timedOut = false;
    let tooLarge = false;
    let failed = '';
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);
    const abort = () => child.kill('SIGKILL');
    signal?.addEventListener('abort', abort, { once: true });
    child.stdout.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        tooLarge = true;
        child.kill('SIGKILL');
      } else chunks.push(chunk);
    });
    child.stderr.resume();
    child.on('error', (error) => {
      failed = error.message;
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      resolve({
        code,
        stdout: Buffer.concat(chunks).toString('utf8'),
        timedOut,
        tooLarge,
        failed,
        aborted: Boolean(signal?.aborted),
      });
    });
  });
}

/**
 * What kind of fix a diagnostic code asks for.
 * @param {unknown} code
 */
export function classifyDiagnostic(code) {
  const value = String(code ?? '');
  if (value.startsWith('schema/')) return 'schema';
  if (value.startsWith('repository-evidence/')) return 'evidence';
  if (
    /unknown-(endpoint|node|target|parent|participant|state|entity|type)/.test(
      value
    )
  )
    return 'reference';
  if (value.startsWith('internal/')) return 'internal';
  if (
    /^(layout|composition|geometry)\//.test(value) ||
    ARCHIFY_TYPES.some((type) => value.startsWith(`${type}/`))
  )
    return 'layout';
  return 'other';
}

/** @type {Record<string, string>} */
export const CATEGORY_HINTS = {
  json: 'candidate 必須是有效的 JSON 物件',
  schema: '有欄位不符合 schema：只使用 diagram_guide 列出的欄位與列舉值',
  evidence:
    'sources 的 path／line／end_line 必須是 read_repo_file 看到的實際檔案與行號（行號從 1 開始，範圍不可超過檔案行數）',
  reference: 'from／to／parent 等必須引用已宣告的 id',
  layout:
    '依 fixes 調整位置或大小；architecture 可改用 layout grid 搭配 row／col',
  internal:
    'archify 無法處理這個 candidate；architecture 每個元件需要 pos+size，或在 layout grid 下提供 row／col',
  other: '依錯誤訊息修正',
  timeout: 'archify 執行逾時，請精簡圖表後再試',
  runner: 'archify 無法執行',
  output: '產生的 HTML 過大，請精簡圖表',
};

/**
 * @param {any} report archify's parsed JSON report
 * @returns {DiagnosticError[]}
 */
function diagnostics(report) {
  const items = Array.isArray(report?.diagnostics) ? report.diagnostics : [];
  const errors = items
    .filter((/** @type {any} */ item) => item?.severity !== 'warning')
    .slice(0, 8)
    .map((/** @type {any} */ item) => ({
      code: String(item.code ?? ''),
      category: classifyDiagnostic(item.code),
      message: String(item.message ?? '').slice(0, 400),
      ...(Array.isArray(item.supportedFixes) && item.supportedFixes.length
        ? {
            fixes: item.supportedFixes
              .slice(0, 3)
              .map((/** @type {unknown} */ fix) => String(fix).slice(0, 200)),
          }
        : {}),
    }));
  if (!errors.length)
    errors.push({
      code: '',
      category: 'other',
      message: String(report?.error ?? 'archify 驗證失敗').slice(0, 400),
    });
  return errors;
}

/**
 * @param {string} category
 * @param {DiagnosticError[]} errors
 * @returns {RenderFailure}
 */
const failure = (category, errors) => ({
  ok: false,
  category,
  hint: CATEGORY_HINTS[category] ?? CATEGORY_HINTS.other,
  errors,
});

/**
 * Element arrays whose items may carry `sources`.
 * @param {any} value a parsed candidate, or any part of it
 */
function stripSources(value) {
  if (Array.isArray(value)) value.forEach(stripSources);
  else if (value && typeof value === 'object') {
    delete value.sources;
    for (const child of Object.values(value)) stripSources(child);
  }
}

/**
 * The candidate archify gets: output path, quality and locale defaults, and
 * the repository identity pinned by the server, never by the model. Without
 * a usable origin, sources cannot be verified and are left out.
 * @param {unknown} input
 * @param {string} type
 * @param {ArchifyRepo | null} [repo]
 */
export function prepareCandidate(input, type, repo) {
  /** @type {any} the model's JSON candidate, edited in place */
  let candidate = input;
  if (typeof candidate === 'string') candidate = JSON.parse(candidate);
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate))
    throw new SyntaxError('candidate must be an object');
  candidate = structuredClone(candidate);
  candidate.schema_version ??= 1;
  candidate.diagram_type = type;
  candidate.meta =
    candidate.meta && typeof candidate.meta === 'object' ? candidate.meta : {};
  candidate.meta.title = String(candidate.meta.title || '架構圖').slice(0, 200);
  candidate.meta.output = 'diagram.html';
  if (!['standard', 'showcase'].includes(candidate.meta.quality_profile))
    candidate.meta.quality_profile = 'showcase';
  candidate.meta.locale ??= 'zh-TW';
  delete candidate.meta.repository;
  const evidence = Boolean(repo?.origin && repo.revision);
  // `evidence` is true only when `repo` is set.
  if (evidence)
    candidate.meta.repository = {
      url: /** @type {ArchifyRepo} */ (repo).origin,
      revision: /** @type {ArchifyRepo} */ (repo).revision,
      link_mode: /** @type {ArchifyRepo} */ (repo).linkMode || 'local-only',
    };
  else stripSources(candidate);
  return { candidate, evidence };
}

/**
 * @typedef {{ ok: false, category: string, hint: string, errors: unknown[] }} RenderFailure
 * @typedef {{ ok: true, html: Buffer, candidate: any, evidence: boolean }} RenderSuccess
 */

/**
 * validate → deliver. Returns `{ ok: true, html, candidate, evidence }` or a
 * classified failure for the model to repair.
 *
 * @param {{
 *   archify: { bin: string },
 *   type: string,
 *   candidate: unknown,
 *   repo?: ArchifyRepo | null,
 *   timeoutMs?: number,
 *   htmlLimit?: number,
 *   signal?: AbortSignal,
 * }} options
 * @returns {Promise<RenderFailure | RenderSuccess>}
 */
export async function renderCandidate({
  archify,
  type,
  candidate: input,
  repo,
  timeoutMs = TIMEOUT_MS,
  htmlLimit = HTML_LIMIT,
  signal,
}) {
  if (!ARCHIFY_TYPES.includes(type))
    return failure('schema', [
      {
        code: 'type',
        category: 'schema',
        message: `type 必須是 ${ARCHIFY_TYPES.join('、')} 之一`,
      },
    ]);
  let prepared;
  try {
    if (typeof input === 'string' && input.length > CANDIDATE_LIMIT)
      throw new SyntaxError('too large');
    prepared = prepareCandidate(input, type, repo);
  } catch (error) {
    return failure('json', [
      {
        code: 'json',
        category: 'json',
        message: `candidate 無法解析：${String(/** @type {{ message?: unknown } | undefined} */ (error)?.message ?? error).slice(0, 200)}`,
      },
    ]);
  }
  const text = JSON.stringify(prepared.candidate, null, 2);
  if (text.length > CANDIDATE_LIMIT)
    return failure('json', [
      { code: 'size', category: 'json', message: 'candidate 超過 200 KB' },
    ]);
  const dir = await mkdtemp(path.join(os.tmpdir(), 'notes-archify-'));
  try {
    await writeFile(path.join(dir, 'candidate.json'), text);
    const quality = prepared.candidate.meta.quality_profile;
    const common = [
      '--json',
      '--quality',
      quality,
      // `evidence` is true only with a repo that has an origin.
      ...(prepared.evidence
        ? ['--repo-root', /** @type {ArchifyRepo} */ (repo).root]
        : []),
    ];
    /** @param {string[]} args */
    const run = (args) =>
      runArchify(archify.bin, args, { cwd: dir, timeoutMs, signal });
    /** @param {ArchifyRun} result */
    const report = async (result) => {
      if (result.aborted)
        return {
          stop: failure('runner', [
            { code: 'cancelled', category: 'runner', message: '已取消' },
          ]),
        };
      if (result.timedOut)
        return {
          stop: failure('timeout', [
            {
              code: 'timeout',
              category: 'timeout',
              message: 'archify 執行逾時',
            },
          ]),
        };
      if (result.tooLarge || result.failed)
        return {
          stop: failure('runner', [
            {
              code: 'runner',
              category: 'runner',
              message: result.failed || 'archify 輸出過大',
            },
          ]),
        };
      try {
        return { json: JSON.parse(result.stdout) };
      } catch {
        return {
          stop: failure('runner', [
            {
              code: 'runner',
              category: 'runner',
              message: 'archify 沒有回傳 JSON',
            },
          ]),
        };
      }
    };
    const validated = await report(
      await run(['validate', type, 'candidate.json', ...common])
    );
    if (validated.stop) return validated.stop;
    if (!validated.json.ok) {
      const errors = diagnostics(validated.json);
      return failure(errors[0].category, errors);
    }
    const delivered = await report(
      await run(['deliver', type, 'candidate.json', 'diagram.html', ...common])
    );
    if (delivered.stop) return delivered.stop;
    if (!delivered.json.ok) {
      const errors = diagnostics(delivered.json);
      return failure(errors[0].category, errors);
    }
    const file = path.join(dir, 'diagram.html');
    if ((await stat(file)).size > htmlLimit)
      return failure('output', [
        { code: 'output', category: 'output', message: 'HTML 超過 5 MB' },
      ]);
    return {
      ok: true,
      html: await readFile(file),
      candidate: prepared.candidate,
      evidence: prepared.evidence,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Compact authoring guide for one type: schema, shared defs and an example.
 * @param {{ path: string }} archify
 * @param {string} type
 */
export async function typeGuide(archify, type) {
  if (!ARCHIFY_TYPES.includes(type))
    return { error: `type 必須是 ${ARCHIFY_TYPES.join('、')} 之一` };
  /** @param {string} file */
  const read = async (file) =>
    JSON.stringify(
      JSON.parse(await readFile(path.join(archify.path, file), 'utf8'))
    );
  return {
    type,
    rules: [
      'Send the whole candidate object to render_diagram. The server sets meta.output, meta.repository and meta.locale; do not invent commits or URLs.',
      'Use zh-TW for labels unless the user asks otherwise; keep code names as written.',
      'Only primary elements carry "sources": [{"path":"src/x.ts","line":10,"end_line":40}] (max 3), copied from read_repo_file line numbers.',
      'Omit meta.viewBox, meta.subtitle, meta.animation and visual_preset. Ids match ^[a-zA-Z][a-zA-Z0-9_-]*$.',
      TYPE_HINTS[type] ?? 'Follow the schema exactly; no extra properties.',
    ],
    schema: await read(`schemas/${type}.schema.json`),
    common: await read('schemas/common.schema.json'),
    example: await read(`examples/${EXAMPLES[type]}`),
  };
}
