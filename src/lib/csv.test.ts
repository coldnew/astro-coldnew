import { expect, test } from 'vitest';
import { parseCsv, toCsv, unguard } from './csv';

test('parses quotes, doubled quotes, newlines in fields, CRLF and BOM', () => {
  expect(
    parseCsv('﻿名稱,備註\r\n"A, B","說 ""你好""\n第二行"\r\n\r\nC,\n')
  ).toEqual([
    ['名稱', '備註'],
    ['A, B', '說 "你好"\n第二行'],
    ['C', ''],
  ]);
  expect(parseCsv('a,b')).toEqual([['a', 'b']]);
  expect(parseCsv('')).toEqual([]);
});

test('writes BOM + CRLF, quotes when needed and guards formulas', () => {
  const csv = toCsv(
    ['名稱', 'n'],
    [
      ['a,b', -3],
      ['=HYPERLINK("x")', 1.5],
      [' padded', 0],
    ]
  );
  expect(csv).toBe(
    '﻿名稱,n\r\n"a,b",-3\r\n"\'=HYPERLINK(""x"")",1.5\r\n" padded",0\r\n'
  );
  const [, ...rows] = parseCsv(csv);
  expect(rows.map((row) => unguard(row[0]))).toEqual([
    'a,b',
    '=HYPERLINK("x")',
    ' padded',
  ]);
  expect(unguard("'plain")).toBe("'plain");
});
