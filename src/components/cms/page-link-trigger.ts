/** `[[` (or full-width `【【` from IME) followed by the page query, up to the caret. */
const OPENERS = ['[[', '【【'];

export type LinkTrigger = { start: number; query: string };

export function findLinkTrigger(textBeforeCaret: string): LinkTrigger | null {
  let start = -1;
  for (const opener of OPENERS)
    start = Math.max(start, textBeforeCaret.lastIndexOf(opener));
  if (start < 0) return null;
  const query = textBeforeCaret.slice(start + 2);
  // Closing brackets or long text mean the user is not choosing a page.
  if (/[\]】\n]/.test(query) || query.length > 80) return null;
  return { start, query };
}

/** Only a freshly typed opener opens the picker; old `[[` text stays inert. */
export function opensLinkTrigger(textBeforeCaret: string) {
  return OPENERS.some((opener) => textBeforeCaret.endsWith(opener));
}
