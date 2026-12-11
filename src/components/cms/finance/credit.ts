import type { Account } from './finance-types';

export type CreditUsage = {
  limit: number;
  used: number;
  available: number;
  /** Share of the limit in use, 0–100 and above when over the limit. */
  percent: number;
};

/** Available credit on a card with a limit; card debt is a negative balance. */
export function creditUsage(
  account: Pick<Account, 'type' | 'balance' | 'creditLimit'>
): CreditUsage | null {
  const limit = account.creditLimit ?? 0;
  if (account.type !== 'credit' || limit <= 0) return null;
  const used = Math.max(-account.balance, 0);
  return {
    limit,
    used,
    available: limit - used,
    percent: Math.round((used / limit) * 100),
  };
}
