// @ts-check
import os from 'node:os';
import {
  ARCHIFY_TYPES,
  detectArchify,
  renderCandidate,
  typeGuide,
} from '../ai/archify-runner.mjs';

/**
 * `diagram_guide` and `render_diagram` for the AI agent (AI13b). A rendered
 * diagram becomes a pending preview (see diagram-store.mjs); nothing is
 * written to a note until the user inserts or applies it.
 */

/** First draft plus three repair rounds. */
export const MAX_DIAGRAM_ATTEMPTS = 4;
export const DIAGRAM_TOOL_NAMES = new Set(['diagram_guide', 'render_diagram']);

const DIAGRAM_HINT = [
  '使用者要求畫圖（架構、流程、時序、資料流、狀態、ERD、類別、樹狀、時間軸、瀑布）時，使用 archify 產生可預覽的圖表：',
  '先讀取使用者指定的來源：目前筆記用 read_note，repository 才用 inspect_repo／read_repo_file。接著用 diagram_guide(type) 取得 JSON 格式，最後用 render_diagram 送出完整 candidate 物件。',
  'repository 架構預設用 architecture，檔案／模組結構用 tree。主要元素的 sources 用 read_repo_file 看到的路徑與行號；meta.repository、meta.output 由系統填入。',
  `render_diagram 回傳驗證錯誤時依 errors 與 hint 修正後重送，最多修正 ${MAX_DIAGRAM_ATTEMPTS - 1} 次。`,
  '成功後只用一句話說明圖表內容，不要貼出 JSON 或 HTML。',
].join('');
export const MERMAID_HINT =
  '這台伺服器沒有安裝 archify：使用者要求畫圖時，改用一個 ```mermaid 程式碼區塊回覆（例如 flowchart），並簡短說明 archify 未安裝，可在 AI 設定指定位置。';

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

export const DIAGRAM_TOOLS = [
  definition(
    'diagram_guide',
    'Get the archify JSON schema, shared definitions, rules and an example for one diagram type. Call once before the first render_diagram of that type.',
    { type: { type: 'string', enum: ARCHIFY_TYPES } },
    ['type']
  ),
  definition(
    'render_diagram',
    'Validate and render an archify diagram candidate (a JSON object following diagram_guide) into an interactive HTML preview for the user. Returns errors to fix when validation fails.',
    {
      type: { type: 'string', enum: ARCHIFY_TYPES },
      repo: {
        type: 'string',
        description:
          'The repository the diagram describes (same value as for inspect_repo); omit for diagrams not about a repo',
      },
      candidate: {
        type: 'object',
        description: 'The complete archify candidate',
      },
    },
    ['type', 'candidate']
  ),
];

/**
 * @param {object} options
 * @param {() => Promise<{ archifyPath?: string }>} options.settings
 * @param {{ put: Function }} options.store
 * @param {{ open: Function }} [options.repoTools]
 * @param {string} [options.home]
 * @param {typeof detectArchify} [options.detect]
 * @param {typeof renderCandidate} [options.render]
 * @param {() => Date} [options.now]
 */
export function createDiagramTools({
  settings,
  store,
  repoTools,
  home = os.homedir(),
  detect = detectArchify,
  render = renderCandidate,
  now = () => new Date(),
}) {
  const archify = async () =>
    detect((await settings()).archifyPath ?? '', home);
  /** Tools and the system hint for this request; Mermaid when archify is missing. */
  async function prepare() {
    const found = await archify();
    return found.found
      ? { tools: DIAGRAM_TOOLS, hint: DIAGRAM_HINT, archify: found }
      : { tools: [], hint: MERMAID_HINT, archify: found };
  }
  /**
   * @param {string} name
   * @param {Record<string, any>} args the model's tool arguments
   * @param {Record<string, any>} context the agent's per-answer state, updated here
   */
  async function run(name, args, context) {
    const found = context.archify ?? (await archify());
    if (!found.found) return { error: 'archify 未安裝，請改用 mermaid 區塊' };
    if (name === 'diagram_guide')
      return typeGuide(found, String(args.type ?? ''));
    if (name !== 'render_diagram') return { error: `未知工具 ${name}` };
    if (context.diagram)
      return { error: '這次回答已經產生一張圖表；請直接回覆說明' };
    if (context.requireDiagramPage && !context.activePageId)
      return {
        error: '請使用者先開啟要插入圖表的筆記，再提出要求',
      };
    context.diagramAttempts = (context.diagramAttempts ?? 0) + 1;
    const attempt = context.diagramAttempts;
    if (attempt > MAX_DIAGRAM_ATTEMPTS)
      return {
        error: `已修正 ${MAX_DIAGRAM_ATTEMPTS - 1} 次仍未通過驗證，請停止並向使用者說明原因`,
        stop: true,
      };
    context.emit?.({ type: 'step', step: 'validate', attempt });
    let repo = null;
    if (args.repo) {
      try {
        repo = await repoTools?.open(args.repo, context);
      } catch (error) {
        return {
          error: /** @type {Error} */ (error).message,
          code: /** @type {NodeJS.ErrnoException} */ (error).code,
        };
      }
    } else repo = context.lastRepo ?? null;
    const result = await render({
      archify: found,
      type: String(args.type ?? ''),
      candidate: args.candidate,
      repo,
      signal: context.signal,
    });
    if (!result.ok) {
      context.diagramPhase = 'failed';
      context.emit?.({
        type: 'step',
        step: 'invalid',
        attempt,
        category: result.category,
      });
      return {
        ok: false,
        attempt,
        remaining: MAX_DIAGRAM_ATTEMPTS - attempt,
        category: result.category,
        hint: result.hint,
        errors: result.errors,
      };
    }
    const meta = {
      type: String(args.type),
      title: result.candidate.meta.title,
      repo: repo?.display ?? '',
      commit: repo?.revision ?? '',
      date: (repo?.date || now().toISOString()).slice(0, 10),
      evidence: result.evidence,
      attempts: attempt,
    };
    const id = await store.put({
      html: result.html,
      candidate: result.candidate,
      meta,
    });
    context.diagram = { id, ...meta };
    context.diagramPhase = 'done';
    context.emit?.({ type: 'step', step: 'done', attempt });
    return {
      ok: true,
      note: '圖表已產生，使用者會看到預覽並決定是否插入；請用一句話說明。',
      ...(result.evidence
        ? {}
        : {
            warning:
              '這個 repository 沒有 https／SSH origin，圖表中的來源連結已移除',
          }),
    };
  }
  return { prepare, run, archify };
}
