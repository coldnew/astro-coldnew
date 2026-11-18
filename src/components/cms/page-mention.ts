/** A page that can be attached to an AI request with @. */
export type MentionPage = {
  id: string;
  title: string;
  icon?: string;
  deletedAt?: string;
};

/** The `@query` being typed just before the caret, if any. */
export function mentionAt(
  text: string,
  caret: number
): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const match = /(?:^|\s)@([^\s@]{0,40})$/.exec(before);
  if (!match) return null;
  return { start: caret - match[1].length - 1, query: match[1] };
}

/** Live pages whose title contains the query, title-prefix matches first. */
export function matchMentionPages<T extends MentionPage>(
  pages: readonly T[],
  query: string,
  exclude: readonly string[] = [],
  limit = 6
): T[] {
  const typed = query.trim().toLowerCase();
  return pages
    .filter(
      (page) =>
        !page.deletedAt &&
        !exclude.includes(page.id) &&
        (!typed || (page.title || '').toLowerCase().includes(typed))
    )
    .map((page, index) => ({
      page,
      index,
      rank: (page.title || '').toLowerCase().startsWith(typed) ? 0 : 1,
    }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, limit)
    .map(({ page }) => page);
}

/** Replaces the typed `@query` with the page's title in 「」. */
export function insertMention(
  text: string,
  mention: { start: number; query: string },
  title: string
) {
  const end = mention.start + 1 + mention.query.length;
  const inserted = `「${title || '未命名頁面'}」`;
  return {
    text: `${text.slice(0, mention.start)}${inserted}${text.slice(end)}`,
    caret: mention.start + inserted.length,
  };
}
