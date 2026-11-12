import { expect, test } from 'vitest';
import { slashCompletion } from './slash-complete';

const items = [
  { id: 'LinkPicker', title: '連結', keywords: ['link', 'url', 'github'] },
  { id: 'Linked', title: '資料庫檢視', keywords: ['linked', 'database'] },
  { id: 'Image', title: '圖片', keywords: ['image', 'photo'] },
];

test('completes to the highlighted item, shortest name first', () => {
  expect(slashCompletion('lin', items)).toEqual({
    text: 'link',
    item: items[0],
  });
  expect(slashCompletion('LIN', items)?.text).toBe('link');
  expect(slashCompletion('lin', items, 1)).toEqual({
    text: 'linked',
    item: items[1],
  });
  expect(slashCompletion('gi', items)?.text).toBe('github');
  expect(slashCompletion('連', items)?.text).toBe('連結');
});

test('falls back to the next matching item, or nothing', () => {
  // The highlighted image item has no name starting with "da".
  expect(slashCompletion('da', items, 2)?.text).toBe('database');
  // Already the highlighted item's name: Tab leaves it as it is.
  expect(slashCompletion('link', items, 0)).toBeNull();
  expect(slashCompletion('link', items, 1)?.text).toBe('linked');
  expect(slashCompletion('zzz', items)).toBeNull();
  expect(slashCompletion('', items)).toBeNull();
});
