/** How pasted plain text should enter the visual editor. */
export type PasteKind = 'blocks' | 'inline' | null;

const BLOCK_SYNTAX =
  /^(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|>\s?|```|~~~|[-*+] \[[ xX]\]\s|\|.*\|\s*$|(?:-{3,}|\*{3,})\s*$|<details>|<Callout\b)/m;
const INLINE_SYNTAX =
  /\*\*[^*\n]+\*\*|(?:^|[^\w*])\*[^*\s][^*\n]*\*|`[^`\n]+`|\[[^\]\n]+\]\([^)\s]+\)|~~[^~\n]+~~/;

export function normalizePasted(text: string) {
  return text.replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, '');
}

/**
 * Markdown structure becomes blocks; one line with inline Markdown becomes
 * formatted text at the caret. Rich clipboard HTML without Markdown keeps the
 * browser's own paste.
 */
export function pasteKind(text: string, hasHtml: boolean): PasteKind {
  const value = normalizePasted(text);
  if (!value) return null;
  const multiline = value.includes('\n');
  if (BLOCK_SYNTAX.test(value)) return 'blocks';
  if (multiline) return hasHtml ? null : 'blocks';
  return INLINE_SYNTAX.test(value) ? 'inline' : null;
}
