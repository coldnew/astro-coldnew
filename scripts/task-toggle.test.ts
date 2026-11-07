import { expect, test } from 'vitest';
import { toggleTaskLine } from './task-toggle.mjs';

const body =
  '# Plan\n\n- [ ] 寄信 <Date value="2026-11-09" />\n  - [x] 子項\n1. [ ] 編號\n- 普通\n';

test('only the task marker on that line changes', () => {
  expect(toggleTaskLine(body, 3, true, '寄信')).toBe(
    body.replace('- [ ] 寄信', '- [x] 寄信')
  );
  expect(toggleTaskLine(body, 4, false)).toBe(
    body.replace('  - [x] 子項', '  - [ ] 子項')
  );
  expect(toggleTaskLine(body, 5, true)).toBe(
    body.replace('1. [ ] 編號', '1. [x] 編號')
  );
});

test('stale lines are conflicts', () => {
  expect(() => toggleTaskLine(body, 6, true)).toThrow(/不是待辦/);
  expect(() => toggleTaskLine(body, 99, true)).toThrow(/不是待辦/);
  expect(() => toggleTaskLine(body, 3, true, '別的')).toThrow(/已變更/);
});
