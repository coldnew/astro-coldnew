import { describe, expect, it } from 'vitest';
import { defaultReads } from './finance-prefetch';

const overview = {
  baseCurrency: 'TWD',
  accounts: [{ currency: 'USD', type: 'bank', archived: 0 }],
};

describe('defaultReads', () => {
  it('asks for the tabs’ first screens with their own params', () => {
    const reads = defaultReads(overview, new Date(2026, 11, 31));
    const keys = reads.map(
      ([route, p]) => `${route}?${new URLSearchParams(p)}`
    );
    expect(keys).toContain(
      '/transactions?limit=2000&from=2026-12-01&to=2026-12-31'
    );
    expect(keys).toContain('/reports?from=2026-01&to=2026-12&currency=USD');
    expect(keys).toContain('/review?period=month&at=2026-11&currency=USD');
    expect(keys).toContain('/budgets?month=2026-12&currency=TWD');
    expect(keys).not.toContain('/investments?');
  });

  it('adds holdings only when an investment account is open', () => {
    const reads = defaultReads({
      ...overview,
      accounts: [{ currency: 'TWD', type: 'investment', archived: 0 }],
    });
    expect(reads.some(([route]) => route === '/investments')).toBe(true);
  });
});
