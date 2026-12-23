import { expect, it } from 'vitest';
import { missingCategories, SUGGESTED_CATEGORIES } from './category-template';

it('adds only what is missing, parents before children', () => {
  const all = missingCategories(new Set());
  const count = SUGGESTED_CATEGORIES.reduce(
    (n, g) => n + 1 + g.children.length,
    0
  );
  expect(all).toHaveLength(count);
  expect(all[0]).toMatchObject({ name: '飲食', child: '' });
  expect(all[1]).toMatchObject({ name: '飲食', child: '早餐' });
  const some = missingCategories(
    new Set(['expense:飲食', 'expense:飲食/午餐'])
  );
  expect(
    some.filter((item) => item.name === '飲食').map((item) => item.child)
  ).toEqual(['早餐', '晚餐', '飲料點心', '食材', '聚餐']);
});
