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
