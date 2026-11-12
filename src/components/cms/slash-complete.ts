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
