import { expect, test } from 'vitest';
import { parseFormula, runFormula } from './formula';

const values: Record<string, unknown> = {
  價格: 120,
  數量: 3,
  名稱: 'DDIA',
  完成: false,
  期限: '2026-11-20',
  標籤: ['技術', '書'],
  空: null,
};
const run = (source: string) =>
  runFormula(
    source,
    (name) => (name in values ? (values[name] as never) : null),
    '2026-11-07'
  );

test('arithmetic, precedence, comparison and logic', () => {
  expect(run('prop("價格") * prop("數量") + 1').value).toBe(361);
  expect(run('(1 + 2) * 3 - 10 % 4').value).toBe(7);
  expect(run('-prop("數量") + 5').value).toBe(2);
  expect(run('prop("價格") >= 100 and not prop("完成")').value).toBe(true);
  expect(run('prop("完成") || prop("數量") > 5').value).toBe(false);
  expect(run('"a" == "a" && 1 != 2').value).toBe(true);
});

test('text, dates, lists and functions', () => {
  expect(run('concat(prop("名稱"), " x", prop("數量"))').value).toBe('DDIA x3');
  expect(run('prop("名稱") + "!"').value).toBe('DDIA!');
  expect(
    run(
      'if(prop("完成"), "完成", concat("剩 ", dateBetween(prop("期限"), today(), "days"), " 天"))'
    ).value
  ).toBe('剩 13 天');
  expect(run('dateAdd(prop("期限"), 2, "weeks")').value).toBe('2026-12-04');
  expect(run('dateBetween("2027-02-01", "2026-11-07", "months")').value).toBe(
    3
  );
  expect(run('contains(prop("標籤"), "書")').value).toBe(true);
  expect(run('length(prop("標籤"))').value).toBe(2);
  expect(run('empty(prop("空"))').value).toBe(true);
  expect(run('round(10 / 3, 2)').value).toBe(3.33);
  expect(run('max(1, prop("數量"), 2)').value).toBe(3);
  expect(run('upper("ab") + lower("CD")').value).toBe('ABcd');
  expect(run('「中文引號」').value).toBe('中文引號');
});

test('errors name the position and never throw', () => {
  expect(run('1 +').error).toBe('第 4 個字元：公式在這裡意外結束');
  expect(run('prop("價格" * 2').error).toMatch(/需要「\)」/);
  expect(run('價格 * 2').error).toMatch(/prop\("名稱"\)/);
  expect(run('nope(1)').error).toBe('沒有函式「nope」');
  expect(run('1 / 0').error).toBe('不能除以 0');
  expect(run('"open').error).toMatch(/第 1 個字元：字串沒有結束/);
  expect(run('1 2').error).toMatch(/多出內容/);
  expect(run('1 $ 2').error).toMatch(/無法辨識/);
  expect(() => parseFormula('constructor.constructor("x")()')).toThrow();
});

test('only the given properties are reachable', () => {
  expect(run('prop("constructor")').value).toBeNull();
  expect(run('prop("__proto__")').value).toBeNull();
  expect(run('constructor(1)').error).toBe('沒有函式「constructor」');
  expect(run('toString()').error).toBe('沒有函式「toString」');
});
