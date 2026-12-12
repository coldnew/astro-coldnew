import { textFingerprint } from '../../lib/editor-draft.mjs';
import type { ChatEditorDraft, ChatProposal } from './ChatView';

/** One-tap writing help for the open note; `prompt` is what the AI reads. */
export const PAGE_TASKS = [
  {
    label: '續寫草稿',
    prompt:
      '請閱讀目前筆記，接著寫下一段草稿。保持原本語氣與格式，先讓我預覽，再決定是否放入筆記。',
  },
  {
    label: '改善文字',
    prompt:
      '請閱讀目前筆記，改善段落結構、語句與錯字。先提出可檢查的修改，等我確認後再套用。',
  },
  {
    label: '畫架構圖',
    prompt:
      '請閱讀目前筆記，根據文中的元件與關係草擬一張架構圖。若資料不足，標示你的假設；先產生可預覽的圖表，等我確認後再插入筆記。',
  },
] as const;

const EXTRA = '\n\n補充要求：';

/** The message a task sends: its prompt, plus anything typed in the box. */
export function taskQuestion(prompt: string, extra: string) {
  const more = extra.trim();
  return more ? `${prompt}${EXTRA}${more}` : prompt;
}

/** A sent question as the user should see it: the task name, not its prompt. */
export function describeQuestion(content: string) {
  for (const task of PAGE_TASKS) {
    if (content === task.prompt) return { task: task.label, extra: '' };
    if (content.startsWith(`${task.prompt}${EXTRA}`))
      return {
        task: task.label,
        extra: content.slice(task.prompt.length + EXTRA.length),
      };
  }
  return { task: '', extra: content };
}

/**
 * An answer added to the open note, as an editor proposal so the editor's
 * apply and undo checks cover it. It goes after the paragraph holding the
 * selection, or at the end of the note.
 */
export function replyInsertion(
  draft: ChatEditorDraft,
  reply: string,
  pageId: string,
  id: string
): ChatProposal {
  const body = draft.markdown;
  const text = reply.trim();
  const after = draft.selection?.end;
  const boundary = after === undefined ? -1 : body.indexOf('\n\n', after);
  const at = boundary < 0 ? body.length : boundary;
  const before = body.slice(0, at).replace(/\s+$/, '');
  const rest = body.slice(at).replace(/^\s+/, '');
  const markdown = `${before ? `${before}\n\n` : ''}${text}\n${rest ? `\n${rest}` : ''}`;
  return {
    id,
    kind: 'edit',
    title: '',
    pageId,
    markdown,
    revision: draft.revision,
    base: 'editor',
    baseFingerprint: textFingerprint(body),
    status: 'pending',
  };
}
