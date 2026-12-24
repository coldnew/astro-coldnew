import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFinanceBudgets } from '../../scripts/finance/finance-store/budgets.mjs';
import { today } from '../../scripts/finance/finance-store/values.mjs';
import { shiftMonth as uiShiftMonth } from '../components/cms/finance/month';
import { periodRange } from '../components/cms/finance-app-model';
import { addDays, monthEnd, shiftMonth } from './calendar-dates.mjs';

// Finance dates and months are calendar values (YYYY-MM-DD / YYYY-MM): their
// arithmetic never depends on the time zone, while "today" is the user's
// local calendar date, on the server and in the browser alike.

const storeShiftMonth = createFinanceBudgets(
  {} as Parameters<typeof createFinanceBudgets>[0]
).shiftMonth;

const ZONES = [
  'Asia/Taipei',
  'America/Los_Angeles',
  'Pacific/Apia',
  'Pacific/Kiritimati',
  'UTC',
];
const original = process.env.TZ;
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  process.env.TZ = original;
});

describe.each(ZONES)('in %s', (zone) => {
  beforeEach(() => {
    process.env.TZ = zone;
  });

  it('shifts months the same way in the browser and the store', () => {
    for (const [month, by, expected] of [
      ['2026-01', -1, '2025-12'],
      ['2026-12', 1, '2027-01'],
      ['2026-03', -14, '2025-01'],
      ['2026-11', 25, '2028-12'],
      ['0099-12', 1, '0100-01'],
      ['0100-01', -1, '0099-12'],
      ['9999-11', 1, '9999-12'],
    ] as const) {
      expect(shiftMonth(month, by), `${month} ${by}`).toBe(expected);
      expect(uiShiftMonth(month, by), `ui ${month} ${by}`).toBe(expected);
      expect(storeShiftMonth(month, by), `store ${month} ${by}`).toBe(expected);
    }
  });

  it('adds days and finds month ends by the calendar alone', () => {
    // Samoa skipped 2011-12-30 locally; the calendar did not.
    expect(addDays('2011-12-29', 1)).toBe('2011-12-30');
    expect(addDays('2011-12-31', -2)).toBe('2011-12-29');
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
    expect(addDays('2026-11-01', 1)).toBe('2026-11-02');
    expect(addDays('2024-02-10', 20)).toBe('2024-03-01');
    expect(addDays('2026-01-15', -20)).toBe('2025-12-26');
    expect(monthEnd('2024-02')).toBe('2024-02-29');
    expect(monthEnd('2026-02')).toBe('2026-02-28');
    expect(monthEnd('2026-12')).toBe('2026-12-31');
  });

  it('periods follow the local calendar date', () => {
    expect(periodRange('month', new Date(2026, 0, 31, 23, 59))).toEqual({
      from: '2026-01-01',
      to: '2026-01-31',
    });
    expect(periodRange('last-month', new Date(2026, 2, 1, 0, 0))).toEqual({
      from: '2026-02-01',
      to: '2026-02-28',
    });
    expect(periodRange('year', new Date(2026, 11, 31, 23, 59))).toEqual({
      from: '2026-01-01',
      to: '2026-12-31',
    });
  });
});

describe('today is the local calendar date', () => {
  it.each([
    // 00:30 on 1 February in Taipei is still 31 January in UTC.
    ['Asia/Taipei', '2026-01-31T16:30:00Z', '2026-02-01'],
    ['Asia/Taipei', '2026-01-31T15:59:59Z', '2026-01-31'],
    // 23:30 on 31 January in Los Angeles is already 1 February in UTC.
    ['America/Los_Angeles', '2026-02-01T07:30:00Z', '2026-01-31'],
    ['America/Los_Angeles', '2026-02-01T08:00:00Z', '2026-02-01'],
    ['America/Los_Angeles', '2027-01-01T07:59:00Z', '2026-12-31'],
  ])('%s at %s', (zone, instant, expected) => {
    process.env.TZ = zone;
    vi.setSystemTime(new Date(instant));
    expect(today()).toBe(expected);
    expect(periodRange('month')).toEqual({
      from: `${expected.slice(0, 7)}-01`,
      to: monthEnd(expected.slice(0, 7)),
    });
  });
});
