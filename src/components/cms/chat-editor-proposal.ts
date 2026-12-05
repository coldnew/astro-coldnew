import { textFingerprint } from '../../lib/editor-draft.mjs';
import { joinList } from './post-values';

/** The parts of an AI proposal the editor needs to apply it. */
export type EditorProposal = {
  id: string;
  kind: string;
  pageId?: string;
  revision?: string;
  base?: string;
  baseFingerprint?: string;
  markdown?: string;
  frontmatter?: Record<string, unknown>;
};

/** What the editor shows now, for checking a proposal against it. */
export type EditorState = {
  pageId?: string;
  revision?: string;
  markdown: string;
  locked: boolean;
  conflict: boolean;
  form: { title: string; description: string; tags: string };
};

type FormFields = EditorState['form'];

/** Enough to apply a proposal, and to put the editor back afterwards. */
export type EditorProposalRecord = {
  before: { markdown: string; form: Partial<FormFields> };
  after: { markdown: string; form: Partial<FormFields> };
};

const FIELDS = ['title', 'description', 'tags'] as const;

/**
 * The editor text and fields after an editor-based proposal, or why it can
 * no longer apply: it is only valid on the exact text it was made from.
 */
export function planEditorProposal(
  proposal: EditorProposal,
  state: EditorState
): { error: string } | EditorProposalRecord {
  if (proposal.base !== 'editor')
    return { error: '這項建議不是依編輯器內容產生' };
  if (!state.pageId || proposal.pageId !== state.pageId)
    return { error: '請先開啟這篇筆記再套用建議' };
  if (state.locked) return { error: '筆記已鎖定，無法套用' };
  if (state.conflict) return { error: '請先處理儲存衝突再套用 AI 建議' };
  if (proposal.revision !== state.revision)
    return { error: '筆記已更新，請重新請 AI 依最新內容修改' };
  if (textFingerprint(state.markdown) !== proposal.baseFingerprint)
    return { error: '編輯器內容在 AI 提出建議後已變更，請重新請 AI 修改' };
  const markdown =
    proposal.kind === 'edit' && typeof proposal.markdown === 'string'
      ? proposal.markdown
      : state.markdown;
  const before: Partial<FormFields> = {};
  const after: Partial<FormFields> = {};
  for (const field of FIELDS) {
    if (!proposal.frontmatter || !(field in proposal.frontmatter)) continue;
    const value = proposal.frontmatter[field];
    before[field] = state.form[field];
    after[field] = field === 'tags' ? joinList(value) : String(value ?? '');
  }
  if (markdown === state.markdown && !Object.keys(after).length)
    return { error: '這項建議沒有可套用的變更' };
  return {
    before: { markdown: state.markdown, form: before },
    after: { markdown, form: after },
  };
}

/**
 * The editor text and fields that undo an applied proposal, or why not:
 * later typing on top of it is never overwritten.
 */
export function planEditorRevert(
  record: EditorProposalRecord | undefined,
  state: EditorState
): { error: string } | EditorProposalRecord['before'] {
  if (!record) return { error: '頁面已重新載入，請從「版本紀錄」或編輯器復原' };
  if (state.locked) return { error: '筆記已鎖定，無法復原' };
  if (state.markdown !== record.after.markdown)
    return {
      error: '套用後又有修改，無法直接復原；請用編輯器的復原或版本紀錄',
    };
  for (const field of FIELDS)
    if (
      field in record.after.form &&
      state.form[field] !== record.after.form[field]
    )
      return { error: '套用後欄位又有修改，無法直接復原' };
  return record.before;
}
