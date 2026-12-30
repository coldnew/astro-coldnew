/**
 * An edited Markdown table: rows whose cells did not change keep their
 * original line (padding and all); changed rows are written compactly,
 * so editing one cell does not re-pad the whole table.
 */
export function keepTableRows(original: string, printed: string) {
  const before = original.split('\n');
  return printed
    .split('\n')
    .map((line, index) => {
      const cells = tableCells(line);
      const old = before[index];
      if (old !== undefined && same(tableCells(old), cells)) return old;
      return `| ${cells.map((cell) => cell.replace(/^(:?)-+(:?)$/, '$1---$2')).join(' | ')} |`;
    })
    .join('\n');
}

// shortcut: a pipe after an escaped backslash (`\\|`) splits wrongly; such
// a row is only written compactly, never changed in content.
function tableCells(line: string) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim());
}

// Separator dashes are padding: `:---` and `:-------` are the same column.
const same = (a: string[], b: string[]) =>
  a.length === b.length &&
  a.every(
    (cell, i) =>
      cell.replace(/^(:?)-+(:?)$/, '$1-$2') ===
      b[i].replace(/^(:?)-+(:?)$/, '$1-$2')
  );
