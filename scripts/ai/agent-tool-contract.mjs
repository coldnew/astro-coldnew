// @ts-check
/**
 * The execution contract for every AI agent tool: what it may touch, who
 * may run it, how long it may take, how much it may return, and where its
 * output came from. Each run is recorded so the answer can show exactly what
 * was executed, and nothing unexecuted is reported as done.
 */
import { ContentError } from '../content/content-errors.mjs';

/**
 * @typedef {'notes' | 'attachments' | 'repo' | 'browser' | 'diagram'} ToolScope
 * @typedef {'read' | 'propose' | 'write' | 'network' | 'render'} ToolAccess
 * @typedef {{
 *   scope: ToolScope,
 *   access: ToolAccess,
 *   timeoutMs: number,
 *   outputLimit: number,
 *   source: string,
 * }} ToolContract
 * @typedef {'ok' | 'error' | 'rejected' | 'timeout' | 'cancelled' | 'failed'} ToolOutcome
 * @typedef {{
 *   tool: string,
 *   scope?: ToolScope,
 *   access?: ToolAccess,
 *   source?: string,
 *   outcome: ToolOutcome,
 *   ms: number,
 *   bytes?: number,
 *   truncated?: boolean,
 *   proposed?: boolean,
 * }} ToolRun One executed (or refused) tool call; never holds arguments or output.
 */

const SECOND = 1000;
const NOTE_OUTPUT = 56_000;

/** @type {Record<string, ToolContract>} */
export const TOOL_CONTRACTS = {
  search_notes: contract('notes', 'read', 10, 24_000, '筆記'),
  read_note: contract('notes', 'read', 10, NOTE_OUTPUT, '筆記'),
  list_recent_notes: contract('notes', 'read', 10, 8_000, '筆記'),
  read_note_images: contract('attachments', 'read', 30, 8_000, '筆記附件'),
  list_files: contract('attachments', 'read', 15, 24_000, '筆記附件'),
  read_file: contract('attachments', 'read', 15, NOTE_OUTPUT, '筆記附件'),
  propose_new_page: contract('notes', 'propose', 10, 4_000, '筆記'),
  propose_append: contract('notes', 'propose', 10, 4_000, '筆記'),
  edit_note: contract('notes', 'write', 60, 8_000, '筆記'),
  write_note: contract('notes', 'write', 60, 8_000, '筆記'),
  create_note: contract('notes', 'write', 60, 8_000, '筆記'),
  update_properties: contract('notes', 'write', 60, 8_000, '筆記'),
  inspect_repo: contract('repo', 'read', 150, NOTE_OUTPUT, 'Git repository'),
  read_repo_file: contract('repo', 'read', 60, NOTE_OUTPUT, 'Git repository'),
  clone_repo: contract('repo', 'network', 150, 24_000, 'Git repository'),
  inspect_site: contract('browser', 'network', 60, 24_000, '本站畫面'),
  diagram_guide: contract('diagram', 'read', 15, 24_000, 'archify'),
  render_diagram: contract('diagram', 'render', 120, 24_000, 'archify'),
};

/**
 * @param {ToolScope} scope
 * @param {ToolAccess} access
 * @param {number} seconds
 * @param {number} outputLimit
 * @param {string} source
 * @returns {ToolContract}
 */
function contract(scope, access, seconds, outputLimit, source) {
  return { scope, access, timeoutMs: seconds * SECOND, outputLimit, source };
}

/**
 * Runs one tool under its contract. A tool the model was not offered this
 * turn, or one without a contract, is refused without running. A timeout
 * returns an error to the model (for writes: the outcome is unknown, so the
 * model must re-read); cancelling the answer still ends the whole turn.
 *
 * @template {{ signal?: AbortSignal }} C
 * @param {{
 *   name: string,
 *   offered: ReadonlySet<string>,
 *   context: C,
 *   run: () => Promise<unknown>,
 *   contracts?: Record<string, ToolContract>,
 *   now?: () => number,
 *   refusal?: string,
 * }} options
 * @returns {Promise<{ result: any, run: ToolRun }>}
 */
export async function runContracted({
  name,
  offered,
  context,
  run,
  contracts = TOOL_CONTRACTS,
  now = () => Date.now(),
  refusal,
}) {
  const started = now();
  const terms = Object.hasOwn(contracts, name) ? contracts[name] : undefined;
  /**
   * @param {ToolOutcome} outcome
   * @returns {ToolRun}
   */
  const record = (outcome) => ({
    tool: name,
    ...(terms
      ? { scope: terms.scope, access: terms.access, source: terms.source }
      : {}),
    outcome,
    ms: Math.max(0, now() - started),
  });
  if (!terms || !offered.has(name))
    return {
      result: {
        error:
          refusal ??
          `這次回答沒有提供工具 ${name}，未執行；請只使用提供的工具，並如實告訴使用者無法執行。`,
        code: 'tool_not_available',
      },
      run: record('rejected'),
    };
  const parent = context.signal;
  parent?.throwIfAborted();
  const controller = new AbortController();
  const relay = () => controller.abort(parent?.reason);
  parent?.addEventListener('abort', relay, { once: true });
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  const timedOut = new Promise((resolve) => {
    timer = setTimeout(() => {
      controller.abort(new ContentError('工具執行逾時', 504));
      resolve(TIMEOUT);
    }, terms.timeoutMs);
  });
  // Tools read the signal from the context; this one also ends on timeout.
  context.signal = controller.signal;
  try {
    const result = await Promise.race([run(), timedOut]);
    if (result === TIMEOUT) {
      const seconds = Math.round(terms.timeoutMs / SECOND);
      return {
        result:
          terms.access === 'write'
            ? {
                error: 'timeout',
                outcome: 'unknown',
                message: `${name} 超過 ${seconds} 秒仍未完成，結果未確認；請重新 read_note 確認是否已修改，不要告訴使用者已完成。`,
              }
            : {
                error: 'timeout',
                message: `${name} 超過 ${seconds} 秒未完成，沒有取得結果。`,
              },
        run: record('timeout'),
      };
    }
    const done = record(isToolError(result) ? 'error' : 'ok');
    // A write tool in review mode only proposed the change.
    if (
      /** @type {{ proposed?: unknown } | null} */ (result)?.proposed === true
    )
      done.proposed = true;
    return { result, run: done };
  } catch (error) {
    if (parent?.aborted) {
      Object.assign(error ?? {}, { toolRun: record('cancelled') });
      throw error;
    }
    if (error instanceof ContentError)
      return { result: { error: error.message }, run: record('error') };
    Object.assign(error ?? {}, { toolRun: record('failed') });
    throw error;
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener('abort', relay);
    context.signal = parent;
  }
}

const TIMEOUT = Symbol('timeout');

/** @param {unknown} result */
function isToolError(result) {
  return Boolean(
    result &&
      typeof result === 'object' &&
      !Array.isArray(result) &&
      /** @type {{ error?: unknown }} */ (result).error
  );
}

/**
 * The tool result as the JSON text the model receives. Over the limit it is
 * replaced by a valid JSON notice with a prefix, never cut mid-structure.
 *
 * @param {unknown} result
 * @param {number} limit
 * @returns {{ text: string, bytes: number, truncated: boolean }}
 */
export function limitToolOutput(result, limit) {
  const text = JSON.stringify(result) ?? 'null';
  if (text.length <= limit)
    return { text, bytes: text.length, truncated: false };
  const notice = {
    truncated: true,
    length: text.length,
    limit,
    note: '工具輸出超過上限，以下只是開頭；請改用 offset、較小範圍或更精確的查詢分段讀取，不要假設看過其餘內容。',
    preview: '',
  };
  const room = Math.max(0, limit - JSON.stringify(notice).length - 16);
  notice.preview = text.slice(0, room);
  // Escapes can make the preview longer once serialized; trim to fit.
  let out = JSON.stringify(notice);
  while (out.length > limit && notice.preview.length) {
    notice.preview = notice.preview.slice(
      0,
      Math.floor(notice.preview.length * 0.9)
    );
    out = JSON.stringify(notice);
  }
  return { text: out, bytes: text.length, truncated: true };
}

const TOOL_NAMES = Object.keys(TOOL_CONTRACTS).join('|');
const TEXT_TOOL_CALL = new RegExp(
  `<tool_call>|<\\|tool_call|"(?:name|function)"\\s*:\\s*"(?:${TOOL_NAMES})"|\\b(?:${TOOL_NAMES})\\s*\\(\\s*\\{`
);

/**
 * True when the model wrote a tool call as text instead of calling it: it
 * does not support tools (or this request), and nothing was executed.
 *
 * @param {string} text
 */
export function looksLikeTextToolCall(text) {
  return TEXT_TOOL_CALL.test(text);
}

/**
 * A gateway that validates tool arguments itself answers a malformed call
 * with this text instead of running the tool.
 * @param {string} text
 */
export function gatewayToolError(text) {
  return /^\W*Could not execute tool\(s\)\s*:/i.test(text);
}

/** Claimed actions and the tool runs that make each claim true. */
const CLAIMS = [
  {
    pattern:
      /已(?:經)?(?:成功)?(?:複製|clone|下載)(?:了)?.{0,12}(?:repo|repository|儲存庫)|\b(?:I(?:'ve| have)?\s+)?cloned\b/i,
    tools: ['clone_repo'],
    label: '複製 repository',
  },
  {
    pattern:
      /已(?:經)?(?:開啟|打開|檢視|查看|瀏覽|看過)(?:了)?.{0,6}(?:網站|網頁|頁面|畫面)|(?:也|都|我)看過(?:了)?.{0,6}(?:網站|網頁|畫面)|已(?:經)?(?:擷取|截)(?:了)?(?:圖|畫面)|截圖如下/,
    tools: ['inspect_site'],
    label: '檢視網站或截圖',
  },
  {
    pattern:
      /已(?:經)?(?:直接)?(?:修改|更新|寫入|儲存|改寫)(?:了)?(?:這篇|該|目前的?)?(?:筆記|文章|頁面|內容)|已(?:經)?(?:建立|新增)(?:了)?(?:一篇|新的?)?(?:筆記|頁面)/,
    tools: ['edit_note', 'write_note', 'create_note', 'update_properties'],
    label: '修改或建立筆記',
  },
];

/**
 * Actions the answer says it completed with no successful tool run behind
 * them, as warnings to show next to the answer.
 *
 * @param {string} text
 * @param {readonly ToolRun[]} runs
 * @returns {string[]}
 */
export function unverifiedClaims(text, runs) {
  const done = new Set(
    runs
      .filter((run) => run.outcome === 'ok' && !run.proposed)
      .map((run) => run.tool)
  );
  return CLAIMS.filter(
    (claim) =>
      claim.pattern.test(text) && !claim.tools.some((tool) => done.has(tool))
  ).map(
    (claim) =>
      `回答提到「${claim.label}」，但這次沒有成功執行對應的工具；請勿當作已完成。`
  );
}
