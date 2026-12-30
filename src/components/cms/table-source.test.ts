import { expect, test } from 'vitest';
import { keepTableRows } from './table-source';

test('unchanged rows keep their original lines; the edited row is compact', () => {
  const original =
    '| 函式   | 用途 |\n|:---|---:|\n| **open** | 打開檔案 |\n| `read` | 讀取 |';
  const printed =
    '| 函式       | 用途   |\n| :------- | ---: |\n| **open** | 打開檔案 |\n| `read`   |   寫入 |';
  expect(keepTableRows(original, printed)).toBe(
    '| 函式   | 用途 |\n|:---|---:|\n| **open** | 打開檔案 |\n| `read` | 寫入 |'
  );
});

test('a changed alignment, added row and escaped pipe are written compactly', () => {
  const original = 'a | b\n--- | ---\n1 | x \\| y';
  const printed =
    '| a  | b      |\n| -: | ------ |\n| 1  | x \\| y |\n| 2  | z      |';
  expect(keepTableRows(original, printed)).toBe(
    'a | b\n| ---: | --- |\n1 | x \\| y\n| 2 | z |'
  );
});
