import { ACCOUNT_TYPES } from '../finance-app-model';
import type { Account } from './finance-types';

export type AccountGroup = { key: string; label: string; accounts: Account[] };

/**
 * The account list's sections. Once any account has a group name, sections
 * follow those names (未分組 first, then groups in account order);
 * otherwise they follow account types.
 */
export function accountGroups(accounts: Account[]): AccountGroup[] {
  const open = accounts.filter((item) => !item.archived);
  if (!open.some((item) => item.groupName)) {
    return ACCOUNT_TYPES.map(([type, label]) => ({
      key: `type:${type}`,
      label,
      accounts: open.filter((item) => item.type === type),
    })).filter((group) => group.accounts.length);
  }
  const groups = new Map<string, AccountGroup>([
    ['', { key: 'group:', label: '未分組', accounts: [] }],
  ]);
  for (const item of open) {
    const name = item.groupName ?? '';
    const group = groups.get(name) ?? {
      key: `group:${name}`,
      label: name,
      accounts: [],
    };
    group.accounts.push(item);
    groups.set(name, group);
  }
  return [...groups.values()].filter((group) => group.accounts.length);
}

/** Cash plus the market value of what the account holds. */
export const accountWorth = (account: Account) =>
  account.balance + (account.invested ?? 0);

/** Gain on the account's priced holdings, as a ratio of their cost; null without holdings. */
export function holdingGain(account: Account) {
  const cost = account.investedCost ?? 0;
  if (!cost) return null;
  return ((account.invested ?? 0) - cost) / cost;
}

/** Each currency's total for a section header. */
export function groupTotals(accounts: Account[]) {
  const totals: Record<string, number> = {};
  for (const item of accounts)
    totals[item.currency] = (totals[item.currency] ?? 0) + accountWorth(item);
  return totals;
}

/** The letter on an account's icon: its first letter or character. */
export const monogram = (name: string) =>
  ([...name.trim()][0] ?? '?').toUpperCase();

/**
 * The open accounts' ids in their new order after moving one account within
 * its section, or a whole section (`account` unset), by `step`. 未分組 stays
 * first, as `accountGroups` always lists it there.
 */
export function movedOrder(
  groups: AccountGroup[],
  target: { group: string; account?: string },
  step: -1 | 1
) {
  const list = groups.map((group) => ({
    ...group,
    accounts: [...group.accounts],
  }));
  const at = list.findIndex((group) => group.key === target.group);
  if (at >= 0 && target.account) {
    const accounts = list[at].accounts;
    const from = accounts.findIndex((item) => item.id === target.account);
    const to = from + step;
    if (from >= 0 && to >= 0 && to < accounts.length)
      [accounts[from], accounts[to]] = [accounts[to], accounts[from]];
  } else if (at >= 0) {
    const to = at + step;
    const fixed = (index: number) => list[index]?.key === 'group:';
    if (to >= 0 && to < list.length && !fixed(at) && !fixed(to))
      [list[at], list[to]] = [list[to], list[at]];
  }
  return list.flatMap((group) => group.accounts.map((item) => item.id));
}
