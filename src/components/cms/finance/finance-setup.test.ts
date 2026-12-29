import { describe, expect, it } from 'vitest';
import { setupAccounts } from './FinanceSetup';

describe('setupAccounts', () => {
  it('keeps cash, a named bank and each distinct card; skips blanks', () => {
    expect(
      setupAccounts({
        cash: true,
        bank: ' 玉山銀行 ',
        cards: ['國泰卡', '', '國泰卡', '台新卡 '],
      })
    ).toEqual([
      { name: '現金', type: 'cash' },
      { name: '玉山銀行', type: 'bank' },
      { name: '國泰卡', type: 'credit' },
      { name: '台新卡', type: 'credit' },
    ]);
    expect(setupAccounts({ cash: false, bank: ' ', cards: [] })).toEqual([]);
  });
});
