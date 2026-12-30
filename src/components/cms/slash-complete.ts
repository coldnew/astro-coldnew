/** What a slash item can be found by. */
export type SlashNames = { title: string; keywords?: string[] };

/**
 * Tab in the / menu: the name to complete the typed query to, as in a
 * shell. The highlighted item comes first (so `/lin` → `/link`), then the
 * other matches in order; its shortest name that starts with the query
 * wins. Returns null when the query already names the highlighted item or
 * nothing longer starts with it.
 */
export function slashCompletion<T extends SlashNames>(
  query: string,
  items: readonly T[],
  selected = 0
): { text: string; item: T } | null {
  const typed = query.trim().toLowerCase();
  if (!typed) return null;
  const names = (item: T) => [item.title, ...(item.keywords ?? [])];
  const current = items[selected];
  if (current && names(current).some((name) => name.toLowerCase() === typed))
    return null;
  const order = [current, ...items].filter(Boolean) as T[];
  for (const item of order) {
    const longer = names(item)
      .filter(
        (name) =>
          name.length > typed.length && name.toLowerCase().startsWith(typed)
      )
      .sort((a, b) => a.length - b.length);
    if (longer.length) return { text: longer[0], item };
  }
  return null;
}

/**
 * Matching items, best first: an exact name, then the name starts with the
 * query, then a keyword does, then the name, a keyword or the description
 * contains it. Ties go to the closest match (the shortest matching name:
 * /co lists 程式碼 for "code" before 兩欄 for "columns"), then to the
 * item that lists that name earlier among its keywords (/h: headings'
 * "h1" before the divider's "hr"), then to the plainer block (shorter
 * title: 程式碼 before 多語言程式碼分頁), then to menu order.
 */
export function rankSlashItems<
  T extends SlashNames & { id: string; description?: string },
>(query: string, items: readonly T[]): T[] {
  const typed = query.trim().toLowerCase();
  if (!typed) return [...items];
  /** [kind of match, matching name length, its place among the names]. */
  const score = (item: T): [number, number, number] | null => {
    const names = [item.title, ...(item.keywords ?? []), item.id].map((name) =>
      name.toLowerCase()
    );
    const best = (match: (name: string, index: number) => boolean) => {
      let found: [number, number] | null = null;
      names.forEach((name, index) => {
        if (match(name, index) && (!found || name.length < found[0]))
          found = [name.length, index];
      });
      return found as [number, number] | null;
    };
    const exact = best((name) => name === typed);
    if (exact) return [0, ...exact];
    if (names[0].startsWith(typed)) return [1, names[0].length, 0];
    const starts = best((name, index) => index > 0 && name.startsWith(typed));
    if (starts) return [2, ...starts];
    if (names[0].includes(typed)) return [3, names[0].length, 0];
    const contains = best((name, index) => index > 0 && name.includes(typed));
    if (contains) return [4, ...contains];
    if ((item.description ?? '').toLowerCase().includes(typed))
      return [5, 0, 0];
    return null;
  };
  return items
    .map((item, index) => ({ item, index, score: score(item) }))
    .filter(
      (
        entry
      ): entry is { item: T; index: number; score: [number, number, number] } =>
        Boolean(entry.score)
    )
    .sort(
      (a, b) =>
        a.score[0] - b.score[0] ||
        a.score[1] - b.score[1] ||
        a.score[2] - b.score[2] ||
        a.item.title.length - b.item.title.length ||
        a.index - b.index
    )
    .map((entry) => entry.item);
}

/** How often and when each / item was used, kept in this browser only. */
export type SlashHistory = Record<string, { count: number; last: number }>;

const HALF_LIFE_DAYS = 14;
const DAY = 24 * 60 * 60 * 1000;

/** Adds one use of an item; the history keeps the 30 most relevant. */
export function recordSlashUse(
  history: SlashHistory,
  id: string,
  now = Date.now()
): SlashHistory {
  const next = {
    ...history,
    [id]: { count: (history[id]?.count ?? 0) + 1, last: now },
  };
  const kept = Object.entries(next)
    .sort((a, b) => frecency(b[1], now) - frecency(a[1], now))
    .slice(0, 30);
  return Object.fromEntries(kept);
}

/** Uses count half as much every two weeks since the last one. */
function frecency(use: { count: number; last: number }, now: number) {
  return (
    use.count * 0.5 ** (Math.max(0, now - use.last) / DAY / HALF_LIFE_DAYS)
  );
}

/** The most used items lately, best first, among those still offered. */
export function recentSlashItems<T extends { id: string }>(
  history: SlashHistory,
  items: readonly T[],
  limit = 5,
  now = Date.now()
): T[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  return Object.entries(history)
    .filter(([id, use]) => byId.has(id) && use.count > 0)
    .sort((a, b) => frecency(b[1], now) - frecency(a[1], now))
    .slice(0, limit)
    .map(([id]) => byId.get(id) as T);
}

/** Reads the history, or an empty one when storage is unavailable. */
export function readSlashHistory(
  storage: Pick<Storage, 'getItem'> | undefined
) {
  try {
    const value = JSON.parse(storage?.getItem('notes-slash-recent') ?? '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const history: SlashHistory = {};
    for (const [id, use] of Object.entries(value as Record<string, any>))
      if (Number.isFinite(use?.count) && Number.isFinite(use?.last))
        history[id] = { count: Number(use.count), last: Number(use.last) };
    return history;
  } catch {
    return {};
  }
}

/**
 * For every item, a name that brings it first in the / menu when typed,
 * to show beside it: its first keyword that does (short English names
 * first: 連結 → link, 標題 1 → h1). Items no keyword leads to get none.
 */
export function slashAliases<
  T extends SlashNames & { id: string; description?: string },
>(items: readonly T[]): Map<string, string> {
  const aliases = new Map<string, string>();
  for (const item of items) {
    const keywords = item.keywords ?? [];
    const english = keywords.filter((name) =>
      /^[a-z][a-z0-9-]{0,11}$/i.test(name)
    );
    const others = keywords.filter((name) => !english.includes(name));
    const alias = [...english, ...others].find(
      (name) => rankSlashItems(name, items)[0]?.id === item.id
    );
    if (alias) aliases.set(item.id, alias);
  }
  return aliases;
}

/**
 * The name to show beside an item while a query is typed: the keyword
 * that matches it when that keyword leads to this item (what Tab
 * completes to), or else the item's own alias.
 */
export function slashAlias<
  T extends SlashNames & { id: string; description?: string },
>(item: T, query: string, items: readonly T[], aliases: Map<string, string>) {
  const typed = query.trim().toLowerCase();
  if (typed) {
    const match = (item.keywords ?? [])
      .filter((name) => name.toLowerCase().startsWith(typed))
      .sort((a, b) => a.length - b.length)
      .find((name) => rankSlashItems(name, items)[0]?.id === item.id);
    if (match) return match;
  }
  return aliases.get(item.id) ?? '';
}

/**
 * Sections of the bare / menu, in this order. Within one, items follow
 * the table below (the common ones first: 文字 and headings before
 * Callout), then the menu order.
 */
export const SLASH_GROUPS = [
  '文字',
  '清單',
  '媒體',
  '連結與卡片',
  '版面與頁面',
  '程式與公式',
  '刷題',
  '理財',
  '範本',
  'AI',
  '其他',
] as const;
export type SlashGroup = (typeof SLASH_GROUPS)[number];

const GROUP_OF: Record<string, SlashGroup> = {
  InlineAi: 'AI',
  Paragraph: '文字',
  HeadingOne: '文字',
  HeadingTwo: '文字',
  HeadingThree: '文字',
  Blockquote: '文字',
  KnowledgeCallout: '文字',
  Divider: '文字',
  Footnote: '文字',
  ExcerptBoundary: '文字',
  BulletedList: '清單',
  NumberedList: '清單',
  TodoList: '清單',
  KnowledgeToggle: '清單',
  Image: '媒體',
  ImageCarousel: '媒體',
  VideoEmbed: '媒體',
  KnowledgeFile: '媒體',
  KnowledgePdf: '媒體',
  KnowledgeAudio: '媒體',
  KnowledgeDiagram: '媒體',
  LinkPicker: '連結與卡片',
  KnowledgeEmbed: '連結與卡片',
  KnowledgeLinkButtons: '連結與卡片',
  Columns2: '版面與頁面',
  Columns3: '版面與頁面',
  Table: '版面與頁面',
  KnowledgeTableOfContents: '版面與頁面',
  SubPage: '版面與頁面',
  PageTags: '版面與頁面',
  Database: '版面與頁面',
  KnowledgeDatabaseView: '版面與頁面',
  Code: '程式與公式',
  CodeBlockTabs: '程式與公式',
  Mermaid: '程式與公式',
  MathBlock: '程式與公式',
  KnowledgeSource: '程式與公式',
  LeetCode: '刷題',
  KnowledgeLeetCodeStats: '刷題',
  KnowledgeTestCaseRunner: '刷題',
  KnowledgeCodeSandbox: '刷題',
  FinanceView: '理財',
};

const ORDER = new Map(Object.keys(GROUP_OF).map((id, index) => [id, index]));

export function slashGroup(id: string): SlashGroup {
  if (id.startsWith('KnowledgeFinance')) return '理財';
  if (id.startsWith('TemplateValue:')) return '範本';
  return GROUP_OF[id] ?? '其他';
}

/** The bare / menu: recently used first, then every other item by section. */
export function groupSlashItems<T extends { id: string }>(
  items: readonly T[],
  recent: readonly T[]
): { item: T; section: string }[] {
  const rest = items
    .filter((item) => !recent.includes(item))
    .map((item, index) => ({
      item,
      index,
      group: slashGroup(item.id),
      order: ORDER.get(item.id) ?? Number.MAX_SAFE_INTEGER,
    }))
    .sort(
      (a, b) =>
        SLASH_GROUPS.indexOf(a.group) - SLASH_GROUPS.indexOf(b.group) ||
        a.order - b.order ||
        a.index - b.index
    );
  return [
    ...recent.map((item) => ({ item, section: '最近使用' })),
    ...rest.map(({ item, group }) => ({ item, section: group })),
  ];
}

/** The feature pack a / item belongs to; core blocks have none. */
export function slashFeature(id: string): 'leetcode' | 'finance' | null {
  const group = slashGroup(id);
  return group === '刷題' ? 'leetcode' : group === '理財' ? 'finance' : null;
}

/**
 * Whether a typed "/" opens the menu, from the text before it in the
 * block: at the start of a line, after a space, or after a Chinese
 * character or full-width punctuation (Chinese has no spaces: 「這裡/」).
 * Right after an English letter, digit or symbol it stays a plain slash,
 * so and/or, 1/2, https:// and src/lib type as written.
 */
export function slashOpensAfter(before: string) {
  const previous = [...before].pop();
  if (!previous || /\s/u.test(previous)) return true;
  return /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}　-〿＀-￯]/u.test(
    previous
  );
}

/**
 * A Chinese keyboard types the "/" key as "／" (full-width) or "、". Either
 * one just typed where "/" would open the menu stands in for it.
 */
export function slashLookalikeAt(before: string) {
  const chars = [...before];
  const last = chars.pop();
  return (last === '／' || last === '、') && slashOpensAfter(chars.join(''));
}
