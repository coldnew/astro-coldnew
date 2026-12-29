import type { Entry } from '../finance-app-model';

/** What /ai/finance-parse returns for a question (scripts/finance/finance-parse.mjs). */
export type LedgerQuery = {
  kind: 'expense' | 'income';
  from: string;
  to: string;
  label: string;
  previous: { from: string; to: string; label: string } | null;
  category: string;
  accountId: string;
  payee: string;
  uncertain: string[];
};

export type Summary = {
  /** Minor units per currency. */
  totals: Record<string, number>;
  count: number;
  /** Where the money went: sub-categories of the asked category, else top-level ones. */
  parts: { label: string; currency: string; amount: number }[];
  /** The same money by payment method (account), largest first. */
  accounts: { accountId: string; currency: string; amount: number }[];
  largest: Entry[];
};

const inCategory = (path: string, category: string) =>
  !category || path === category || path.startsWith(`${category}/`);

/**
 * The query's total from the transactions the API returned. A split
 * transaction counts only its lines in the asked category.
 */
export function summarize(entries: Entry[], query: LedgerQuery): Summary {
  const totals: Record<string, number> = {};
  const parts = new Map<
    string,
    { label: string; currency: string; amount: number }
  >();
  const counted: { entry: Entry; amount: number }[] = [];
  const accounts = new Map<
    string,
    { accountId: string; currency: string; amount: number }
  >();
  const payee = query.payee.normalize('NFKC').toLowerCase();
  for (const entry of entries) {
    if (entry.deleted || entry.kind !== query.kind) continue;
    if (payee && !entry.payee.normalize('NFKC').toLowerCase().includes(payee))
      continue;
    const lines = entry.splits.length
      ? entry.splits
      : [{ category: entry.category, amount: entry.amount }];
    let amount = 0;
    for (const line of lines) {
      if (!inCategory(line.category, query.category)) continue;
      amount += line.amount;
      const depth = query.category ? query.category.split('/').length + 1 : 1;
      const label =
        line.category.split('/').slice(0, depth).join('/') || '未分類';
      const key = `${entry.currency} ${label}`;
      const part = parts.get(key) ?? {
        label,
        currency: entry.currency,
        amount: 0,
      };
      part.amount += line.amount;
      parts.set(key, part);
    }
    if (!amount) continue;
    totals[entry.currency] = (totals[entry.currency] ?? 0) + amount;
    const byAccount = accounts.get(entry.accountId) ?? {
      accountId: entry.accountId,
      currency: entry.currency,
      amount: 0,
    };
    byAccount.amount += amount;
    accounts.set(entry.accountId, byAccount);
    counted.push({ entry, amount });
  }
  return {
    totals,
    count: counted.length,
    parts: [...parts.values()].sort((a, b) => b.amount - a.amount),
    accounts: [...accounts.values()].sort((a, b) => b.amount - a.amount),
    largest: counted
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 3)
      .map((item) => item.entry),
  };
}

/** The API filters for a query; the payee is narrowed again in `summarize`. */
export function queryParams(
  query: LedgerQuery,
  range: { from: string; to: string } = query
) {
  const params: Record<string, string> = {
    limit: '2000',
    from: range.from,
    to: range.to,
    kind: query.kind,
  };
  if (query.category) params.category = query.category;
  if (query.accountId) params.accountId = query.accountId;
  if (query.payee) params.text = query.payee;
  return params;
}
