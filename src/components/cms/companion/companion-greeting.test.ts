import { expect, test } from 'vitest';
import { companionGreeting } from './companion-greeting';

const at = (time: string) => new Date(`2026-12-31T${time}`);
const base = { name: '若葉', today: '2026-12-31' };

test('greets by time of day and how long since the last talk', () => {
  expect(companionGreeting({ ...base, now: at('08:00'), days: [] })).toBe(
    '早安！初次見面，我是若葉。今天有什麼計畫？'
  );
  expect(
    companionGreeting({ ...base, now: at('20:00'), days: ['2026-12-30'] })
  ).toBe('晚上好！今天過得怎樣？');
  expect(
    companionGreeting({ ...base, now: at('12:00'), days: ['2026-12-28'] })
  ).toBe('午安！3 天沒見了呢。吃飯了嗎？');
  expect(
    companionGreeting({
      ...base,
      now: at('02:00'),
      days: ['2026-12-01', '2026-12-20'],
    })
  ).toBe('這麼晚還沒睡？好久不見，都 11 天沒聊了。別太累，早點休息喔。');
});

test('today: quiet within three hours, a hello after', () => {
  const days = ['2026-12-31'];
  expect(
    companionGreeting({
      ...base,
      now: at('15:00'),
      days,
      lastAt: at('13:00').toISOString(),
    })
  ).toBe('');
  expect(
    companionGreeting({
      ...base,
      now: at('16:30'),
      days,
      lastAt: at('13:00').toISOString(),
    })
  ).toBe('又見面了。今天還順利嗎？');
});
