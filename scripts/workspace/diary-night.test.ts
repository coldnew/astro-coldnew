import { expect, test } from 'vitest';
import { createDiaryNight, nightDue } from './diary-night.mjs';

test('the set time counts within the diary day, which ends at 04:00', () => {
  const at = (h: number, m = 0) => new Date(2026, 11, 20, h, m);
  expect(nightDue(at(22, 29), '22:30')).toBe(false);
  expect(nightDue(at(22, 30), '22:30')).toBe(true);
  expect(nightDue(at(1), '22:30')).toBe(true);
  expect(nightDue(at(5), '22:30')).toBe(false);
});

test('it runs once a diary day, only on diary workspaces, and only with a private model', async () => {
  const calls: { ids: unknown[]; day: string }[] = [];
  let settings: Record<string, unknown> = {
    diarySummaryAt: '22:30',
    financeEndpoint: '',
    financeModel: '',
  };
  const night = createDiaryNight({
    ai: {
      settings: async () => settings,
      generate: async () => ({ text: '' }),
    },
    daily: {
      summarizeDue: async (ids, day) => {
        calls.push({ ids, day });
        return [];
      },
    },
    workspaces: {
      list: async () => [
        { id: 'personal', features: ['diary'] },
        { id: 'notes' },
      ],
    },
    onError: () => {},
  });
  await night.tick(new Date(2026, 11, 20, 23));
  expect(calls).toEqual([]);
  settings = {
    ...settings,
    financeEndpoint: 'http://127.0.0.1:11434/v1/chat/completions',
    financeModel: 'm',
  };
  await night.tick(new Date(2026, 11, 20, 21));
  await night.tick(new Date(2026, 11, 20, 23));
  await night.tick(new Date(2026, 11, 21, 1));
  expect(calls).toEqual([{ ids: ['personal'], day: '2026-12-20' }]);
  await night.tick(new Date(2026, 11, 21, 23));
  expect(calls.at(-1)?.day).toBe('2026-12-21');
  settings = { ...settings, diarySummaryAt: '' };
  await night.tick(new Date(2026, 11, 22, 23));
  expect(calls).toHaveLength(2);
});
