/** RFC 4180 CSV: quoted fields, doubled quotes, CRLF or LF, optional BOM. */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field === '') quoted = true;
    else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += char;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  // Blank lines are not records.
  return rows.filter((cells) => cells.some((cell) => cell !== ''));
}

// Spreadsheet apps run cells starting with these as formulas.
const FORMULA_START = /^[=+\-@\t\r]/;

/** A CSV cell; text that a spreadsheet would run as a formula gets a leading '. */
function cell(value: string, text: boolean) {
  const safe = text && FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) || safe !== safe.trim()
    ? `"${safe.replaceAll('"', '""')}"`
    : safe;
}

/** CSV with a BOM (so Excel reads UTF-8) and CRLF line ends. */
export function toCsv(header: string[], rows: (string | number)[][]) {
  const line = (cells: (string | number)[]) =>
    cells
      .map((value) =>
        typeof value === 'number' ? String(value) : cell(value, true)
      )
      .join(',');
  return `﻿${[line(header), ...rows.map(line)].join('\r\n')}\r\n`;
}

/** Undo the formula guard added by toCsv. */
export const unguard = (value: string) =>
  /^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value;
