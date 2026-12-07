/** How pasted plain text should enter the visual editor. */
export type PasteKind = 'blocks' | 'inline' | null;

const BLOCK_SYNTAX =
  /^(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|>\s?|```|~~~|[-*+] \[[ xX]\]\s|\|.*\|\s*$|(?:-{3,}|\*{3,})\s*$|<details>|<Callout\b)/m;
const INLINE_SYNTAX =
  /\*\*[^*\n]+\*\*|(?:^|[^\w*])\*[^*\s][^*\n]*\*|`[^`\n]+`|\[[^\]\n]+\]\([^)\s]+\)|~~[^~\n]+~~/;
/** A line that starts its own block, so the line before it needs no break. */
const LINE_STARTS_BLOCK =
  /^\s*(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|\||```|~~~|(?:-{3,}|\*{3,}|_{3,}|={3,})\s*$|<)/;
/** A line after which Markdown already ends the block. */
const LINE_ENDS_BLOCK = /^\s*(?:#{1,6}\s|\||(?:-{3,}|\*{3,}|_{3,})\s*$|<)/;
const FENCE = /^\s*(?:```|~~~)/;
/** HTML elements the editor's own HTML import turns into blocks faithfully. */
const HTML_STRUCTURE = /<(?:p|h[1-6]|ul|ol|li|table|blockquote|pre|img)\b/i;
/** Line breaks the editor's HTML import drops. */
const HTML_LINE_BREAKS = /<br\b|white-space\s*:\s*pre/i;

export function normalizePasted(text: string) {
  return text.replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, '');
}

/**
 * Markdown structure becomes blocks; one line with inline Markdown becomes
 * formatted text at the caret. Structured clipboard HTML (a web page, the
 * editor's own copy) keeps the editor's HTML import; HTML whose lines that
 * import would merge (`<br>`, `white-space: pre`, plain `<div>` lines from
 * code editors, terminals and chat apps) uses the plain text instead.
 */
export function pasteKind(text: string, html: string): PasteKind {
  const value = normalizePasted(text);
  if (!value) return null;
  const multiline = value.includes('\n');
  if (BLOCK_SYNTAX.test(value)) return 'blocks';
  if (multiline) return keepsHtml(html) ? null : 'blocks';
  return INLINE_SYNTAX.test(value) ? 'inline' : null;
}

function keepsHtml(html: string) {
  if (!html.trim()) return false;
  if (html.includes('yoopta-clipboard')) return true;
  return HTML_STRUCTURE.test(html) && !HTML_LINE_BREAKS.test(html);
}

/**
 * Pasted text keeps its line breaks: a single newline inside a paragraph,
 * list item or quote becomes a Markdown hard break. Blank lines still
 * separate paragraphs, and code fences, headings and tables are unchanged.
 */
export function keepLineBreaks(text: string) {
  const lines = text.split('\n');
  let fenced = false;
  return lines
    .map((line, index) => {
      if (FENCE.test(line)) {
        fenced = !fenced;
        return line;
      }
      const next = lines[index + 1];
      if (
        fenced ||
        next === undefined ||
        !line.trim() ||
        !next.trim() ||
        /(?:\\| {2,})$/.test(line) ||
        LINE_ENDS_BLOCK.test(line) ||
        LINE_STARTS_BLOCK.test(next)
      )
        return line;
      // Quote lines continue the quote; anything else must not start a block.
      if (/^\s*>/.test(next) && !/^\s*>/.test(line)) return line;
      return `${line}\\`;
    })
    .join('\n');
}
