import type { Range as SlateRange } from 'slate';

/** What inline AI works on: selected text, blocks, a full document, or an empty line. */
export type InlineAiKind =
  | 'selection'
  | 'block'
  | 'blocks'
  | 'document'
  | 'empty';

/** How inline AI was opened; Space remembers the line it was dismissed on. */
export type InlineAiTrigger =
  | 'space'
  | 'shortcut'
  | 'slash'
  | 'toolbar'
  | 'menu';

export type InlineAiTarget = {
  kind: InlineAiKind;
  blockId: string;
  /** Whole selected blocks, in document order. Present for a multi-block scope. */
  blockIds?: string[];
  /** Selected text or the block's MDX; empty for an empty line. */
  text: string;
  /** The selection inside the block, when 取代 can replace exactly it. */
  range?: SlateRange;
  /** The note's MDX when inline AI opened; any change makes a result stale. */
  body: string;
  trigger: InlineAiTrigger;
};

export type InlineAiAction = {
  id: string;
  label: string;
  prompt: string;
  keywords: string[];
  /** Where the result goes by default. */
  place: 'replace' | 'insert';
  /** A second choice, e.g. the tone or the language. */
  options?: { id: string; label: string; prompt: string }[];
  kinds: InlineAiKind[];
};

const TEXT: InlineAiKind[] = ['selection', 'block', 'blocks'];

export const INLINE_AI_ACTIONS: InlineAiAction[] = [
  {
    id: 'article-draft',
    label: '寫另一版本草稿',
    prompt:
      '根據整篇文章寫出另一個完整版本，保留重要事實、圖片、來源連結與技術細節。可以重組段落並改善敘事，但不要捏造資料。只輸出新文章正文，不要加入前言或編輯說明。',
    keywords: ['draft', 'rewrite', 'article', '另一版本', '草稿', '重寫'],
    place: 'insert',
    kinds: ['document'],
  },
  {
    id: 'article-review',
    label: '檢查整篇文章',
    prompt: '檢查整篇文章的結構、事實表述與可補強處，列出具體建議。',
    keywords: ['review', '文章', '檢查', '建議'],
    place: 'insert',
    kinds: ['document'],
  },
  {
    id: 'improve',
    label: '改善寫作',
    prompt: '改善這段文字的用字、流暢度與結構，保留原意與技術細節。',
    keywords: ['improve', 'rewrite', '潤飾', '改寫', '修改'],
    place: 'replace',
    kinds: TEXT,
  },
  {
    id: 'fix',
    label: '修正錯字與文法',
    prompt: '只修正錯字、標點與文法，不改變原意與語氣。',
    keywords: ['fix', 'spelling', 'grammar', '錯字', '文法', '校對'],
    place: 'replace',
    kinds: TEXT,
  },
  {
    id: 'shorter',
    label: '精簡',
    prompt: '精簡這段文字，保留核心資訊與原意。',
    keywords: ['shorter', 'concise', '縮短', '精簡'],
    place: 'replace',
    kinds: TEXT,
  },
  {
    id: 'longer',
    label: '加長',
    prompt: '延伸這段文字，補充說明、例子或細節，維持原本的語氣。',
    keywords: ['longer', 'expand', '擴寫', '延伸'],
    place: 'replace',
    kinds: TEXT,
  },
  {
    id: 'tone',
    label: '換語氣',
    prompt: '改寫這段文字的語氣。',
    keywords: ['tone', '語氣', '口吻'],
    place: 'replace',
    kinds: TEXT,
    options: [
      { id: 'professional', label: '專業', prompt: '改成專業、正式的語氣。' },
      { id: 'casual', label: '輕鬆', prompt: '改成輕鬆、口語的語氣。' },
      { id: 'direct', label: '直接', prompt: '改成直接、簡潔的語氣。' },
      { id: 'friendly', label: '友善', prompt: '改成友善、親切的語氣。' },
    ],
  },
  {
    id: 'translate',
    label: '翻譯',
    prompt: '翻譯這段文字，保留技術名詞與格式。',
    keywords: ['translate', '翻譯', 'english', '中文'],
    place: 'insert',
    kinds: TEXT,
    options: [
      { id: 'zh-TW', label: '繁體中文', prompt: '翻譯成繁體中文。' },
      { id: 'en', label: 'English', prompt: '翻譯成英文（English）。' },
      { id: 'ja', label: '日本語', prompt: '翻譯成日文（日本語）。' },
    ],
  },
  {
    id: 'summary',
    label: '摘要',
    prompt: '用條列摘要重點，保留重要技術資訊。',
    keywords: ['summary', 'summarize', 'tldr', '摘要', '重點'],
    place: 'insert',
    kinds: ['selection', 'block', 'blocks', 'document', 'empty'],
  },
  {
    id: 'continue',
    label: '接續撰寫',
    prompt: '依照上下文接續撰寫下一段，維持原本的語氣與格式。',
    keywords: ['continue', 'write', '續寫', '接著寫'],
    place: 'insert',
    kinds: ['selection', 'block', 'blocks', 'empty'],
  },
  {
    id: 'explain',
    label: '解釋',
    prompt: '用淺顯的方式解釋這段內容，必要時舉例。',
    keywords: ['explain', '說明', '解釋'],
    place: 'insert',
    kinds: TEXT,
  },
];

/** Actions for the target, filtered by what has been typed (empty: all). */
export function inlineAiActions(kind: InlineAiKind, query: string) {
  const typed = query.trim().toLowerCase();
  const available = INLINE_AI_ACTIONS.filter((action) =>
    action.kinds.includes(kind)
  );
  if (!typed) return available;
  return available.filter((action) =>
    [action.label, action.id, ...action.keywords].some((name) =>
      name.toLowerCase().includes(typed)
    )
  );
}

/** The prompt sent for an action, with its chosen option. */
export function actionPrompt(action: InlineAiAction, optionId?: string) {
  const option = action.options?.find((item) => item.id === optionId);
  return option ? `${action.prompt}${option.prompt}` : action.prompt;
}

/** ⌘J on macOS, Ctrl+J elsewhere; never while an IME is composing. */
export function isInlineAiShortcut(
  event: Pick<
    KeyboardEvent,
    'key' | 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'
  > & { isComposing?: boolean; keyCode?: number },
  mac: boolean
) {
  if (event.isComposing || event.keyCode === 229) return false;
  if (event.altKey || event.shiftKey) return false;
  const modifier = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey;
  return modifier && (event.code === 'KeyJ' || event.key.toLowerCase() === 'j');
}

type SlateLikeNode = { text?: string; type?: string; children?: unknown[] };

/**
 * A paragraph with nothing in it: one empty text leaf, no mention, link or
 * other inline element. Space there opens inline AI.
 */
export function isEmptyParagraph(
  type: string | undefined,
  value: unknown
): boolean {
  if (type !== 'Paragraph' || !Array.isArray(value) || value.length !== 1)
    return false;
  const element = value[0] as SlateLikeNode;
  const children = element?.children;
  if (!Array.isArray(children) || children.length !== 1) return false;
  const leaf = children[0] as SlateLikeNode;
  return typeof leaf?.text === 'string' && leaf.text === '' && !leaf.children;
}

/** The empty-line hint and Space trigger can be turned off per device. */
export const INLINE_AI_SPACE_KEY = 'notes-ai-space-trigger';
export const INLINE_AI_SPACE_EVENT = 'notes:ai-space-trigger';

export function readSpaceTrigger(storage: Pick<Storage, 'getItem'>) {
  try {
    return storage.getItem(INLINE_AI_SPACE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function writeSpaceTrigger(
  storage: Pick<Storage, 'setItem' | 'removeItem'>,
  on: boolean
) {
  try {
    if (on) storage.removeItem(INLINE_AI_SPACE_KEY);
    else storage.setItem(INLINE_AI_SPACE_KEY, 'off');
  } catch {
    /* Private mode: this visit only. */
  }
}
