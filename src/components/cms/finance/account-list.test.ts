import { describe, expect, it } from 'vitest';
import {
  accountGroups,
  accountWorth,
  groupTotals,
  holdingGain,
  monogram,
  movedOrder,
} from './account-list';
import type { Account } from './finance-types';

const account = (fields: Partial<Account>) =>
  ({
    id: fields.name ?? 'x',
    name: 'x',
    currency: 'TWD',
    opening: 0,
    type: 'bank',
    archived: 0,
    sort: 0,
    balance: 0,
    uncleared: 0,
    ...fields,
  }) as Account;

describe('account list', () => {
  const bank = account({ name: '玉山銀行', balance: -2248000 });
  const wallet = account({ name: '錢包', type: 'cash', balance: 10000 });
  const broker = account({
    name: 'Broker',
    type: 'investment',
    currency: 'USD',
    balance: 15975,
    invested: 200000,
    investedCost: 160000,
  });
  const closed = account({ name: '舊帳戶', archived: 1 });

  it('groups by type until a group name is used', () => {
    expect(
      accountGroups([bank, wallet, broker, closed]).map((g) => [
        g.label,
        g.accounts.map((a) => a.name),
      ])
    ).toEqual([
      ['現金', ['錢包']],
      ['銀行', ['玉山銀行']],
      ['投資', ['Broker']],
    ]);
  });

  it('then follows group names, 未分組 first', () => {
    expect(
      accountGroups([
        { ...broker, groupName: '美股帳戶' },
        bank,
        wallet,
        { ...closed, groupName: '舊的' },
      ]).map((g) => [g.label, g.accounts.map((a) => a.name)])
    ).toEqual([
      ['未分組', ['玉山銀行', '錢包']],
      ['美股帳戶', ['Broker']],
    ]);
  });

  it('values investment accounts with their holdings and gain', () => {
    expect(accountWorth(broker)).toBe(215975);
    expect(holdingGain(broker)).toBeCloseTo(0.25);
    expect(holdingGain(bank)).toBeNull();
    expect(groupTotals([bank, wallet, broker])).toEqual({
      TWD: -2238000,
      USD: 215975,
    });
  });

  it('takes the first letter for the icon', () => {
    expect(monogram('玉山銀行')).toBe('玉');
    expect(monogram(' td Ameritrade')).toBe('T');
    expect(monogram('')).toBe('?');
  });
});

it('moves an account within its group, or a whole group, keeping 未分組 first', () => {
  const groups = accountGroups([
    account({ id: 'cash', groupName: '' }),
    account({ id: 'a', groupName: '銀行' }),
    account({ id: 'b', groupName: '銀行' }),
    account({ id: 'card', groupName: '信用卡' }),
  ]);
  expect(movedOrder(groups, { group: 'group:銀行', account: 'b' }, -1)).toEqual(
    ['cash', 'b', 'a', 'card']
  );
  // The first one cannot go higher; the order stays.
  expect(movedOrder(groups, { group: 'group:銀行', account: 'a' }, -1)).toEqual(
    ['cash', 'a', 'b', 'card']
  );
  expect(movedOrder(groups, { group: 'group:信用卡' }, -1)).toEqual([
    'cash',
    'card',
    'a',
    'b',
  ]);
  // 銀行 cannot pass 未分組.
  expect(movedOrder(groups, { group: 'group:銀行' }, -1)).toEqual([
    'cash',
    'a',
    'b',
    'card',
  ]);
});
