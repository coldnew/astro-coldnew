/** Markdown typed by hand that the visual editor turns into formatting. */
export type InlineShortcut = {
  mark: 'bold' | 'italic' | 'strike' | 'code';
  /** Offset of the opening marker within the text. */
  start: number;
  /** Marker length on each side. */
  marker: number;
  content: string;
};

// The content may not start or end with whitespace, like CommonMark emphasis.
const CONTENT = '([^\\s{m}](?:[^{m}\\n]*[^\\s{m}])?)';
const pattern = (marker: string, char: string, guard: string) =>
  new RegExp(`${guard}${marker}${CONTENT.replaceAll('{m}', char)}${marker}$`);
const RULES: [InlineShortcut['mark'], string, RegExp][] = [
  ['bold', '**', pattern('\\*\\*', '*', '(?:^|[^*])')],
  ['strike', '~~', pattern('~~', '~', '(?:^|[^~])')],
  ['code', '`', pattern('`', '`', '(?:^|[^`])')],
  // A single star after a word character is usually arithmetic or a glob.
  ['italic', '*', pattern('\\*', '*', '(?:^|[^*\\w])')],
];

/** Detects a just-closed inline marker pair ending at the caret. */
export function inlineShortcut(textBeforeCaret: string): InlineShortcut | null {
  for (const [mark, marker, regex] of RULES) {
    const match = regex.exec(textBeforeCaret);
    if (!match) continue;
    const content = match[1];
    const start = textBeforeCaret.length - content.length - marker.length * 2;
    return { mark, start, marker: marker.length, content };
  }
  return null;
}

/** A paragraph consisting only of these characters becomes a block. */
export function blockShortcut(blockText: string): 'Divider' | 'Code' | null {
  if (blockText === '---' || blockText === '***') return 'Divider';
  if (blockText === '```') return 'Code';
  return null;
}
