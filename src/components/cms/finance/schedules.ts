import type { Entry } from '../finance-app-model';

export type Schedule = {
  id: string;
  kind: Entry['kind'];
  payee: string;
  category: string;
  memo: string;
  tags: string;
  accountId: string;
  toAccountId: string | null;
  amount: number;
  currency: string;
  frequency: 'day' | 'week' | 'month' | 'year';
  interval: number;
  startDate: string;
  endDate: string;
  autoPost: number;
  active: number;
  next: string | null;
  recorded: number;
};
export type Occurrence = {
  scheduleId: string;
  date: string;
  status: 'overdue' | 'due' | 'upcoming';
  kind: Entry['kind'];
  payee: string;
  category: string;
  accountId: string;
  toAccountId: string | null;
  amount: number;
  currency: string;
  autoPost: number;
};
export const FREQUENCIES: [Schedule['frequency'], string][] = [
  ['day', '天'],
  ['week', '週'],
  ['month', '個月'],
  ['year', '年'],
];
export const frequencyLabel = (frequency: string, interval: number) => {
  const unit = FREQUENCIES.find(([key]) => key === frequency)?.[1] ?? frequency;
  if (interval === 1)
    return (
      { day: '每天', week: '每週', month: '每月', year: '每年' }[frequency] ??
      unit
    );
  return `每 ${interval} ${unit}`;
};
