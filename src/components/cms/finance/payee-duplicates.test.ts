import { expect, it } from 'vitest';
import { likelyDuplicates } from './payee-duplicates';

const p = (payee: string, uses: number) => ({ payee, uses });

it('pairs payees that are the same place, merging into the more used one', () => {
  const pairs = likelyDuplicates([
    p('全家', 10),
    p('全家便利商店', 3),
    p('全家 信義店', 1),
    p('Starbucks', 2),
    p('starbucks', 5),
    p('台電', 4),
    p('台灣大車隊', 2),
    p('7', 1),
  ]).map(({ from, to }) => `${from.payee}→${to.payee}`);
  expect(pairs).toEqual([
    '全家便利商店→全家',
    '全家 信義店→全家',
    'Starbucks→starbucks',
  ]);
});
