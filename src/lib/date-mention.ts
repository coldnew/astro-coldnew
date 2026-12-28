/** Date mentions: `<Date value="2026-11-07" />`, always an absolute day. */
export const DAY = /^\d{4}-\d{2}-\d{2}$/;
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const EN_WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

const pad = (value: number) => String(value).padStart(2, '0');
/** Local calendar day, never UTC, so late evenings stay on the right date. */
export const dayString = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
/** 日記's day ends at 04:00, so writing after midnight still lands on the evening's day. */
export const DIARY_DAY_START_HOUR = 4;
// shortcut: fixed 04:00 for everyone; make it a setting if someone asks for another hour.
export const diaryToday = (now = new Date()) =>
  dayString(new Date(now.getTime() - DIARY_DAY_START_HOUR * 3_600_000));
const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

export function isValidDay(value: unknown): value is string {
  if (typeof value !== 'string' || !DAY.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return (
    date.getFullYear() === y &&
    date.getMonth() === m - 1 &&
    date.getDate() === d
  );
}

export type DateOption = { value: string; label: string };

/** Date choices for an `@` query, most likely first. */
export function dateOptions(query: string, today = new Date()): DateOption[] {
  const q = query.trim().toLowerCase();
  const named: [string[], number][] = [
    [['今天', 'today', 'jt'], 0],
    [['明天', 'tomorrow', 'mt'], 1],
    [['昨天', 'yesterday', 'zt'], -1],
    [['後天'], 2],
  ];
  const result: DateOption[] = [];
  const push = (date: Date, label: string) => {
    const value = dayString(date);
    if (!result.some((item) => item.value === value))
      result.push({ value, label });
  };
  if (!q) {
    for (const [[label], offset] of named.slice(0, 3))
      push(addDays(today, offset), label);
    return result;
  }
  for (const [names, offset] of named)
    if (names.some((name) => name.startsWith(q)))
      push(addDays(today, offset), names[0]);
  // 週五 / 星期五 / friday: the next one on or after today.
  // 下週五 / next friday: that day in the week starting next Monday.
  const week = /^(下(?:週|周|星期)|週|周|星期|next |this )?(.+)$/.exec(q);
  if (week) {
    const prefix = week[1] ?? '';
    const zh = WEEKDAYS.indexOf(week[2]);
    const en =
      week[2].length >= 3
        ? EN_WEEKDAYS.findIndex((day) => day.startsWith(week[2]))
        : -1;
    const target =
      zh >= 0 && prefix && prefix !== 'next ' && prefix !== 'this ' ? zh : en;
    if (target >= 0) {
      const next = prefix.startsWith('下') || prefix === 'next ';
      const dow = today.getDay();
      const delta = next
        ? ((8 - dow) % 7 || 7) + ((target + 6) % 7)
        : (target - dow + 7) % 7;
      push(addDays(today, delta), `${next ? '下' : ''}週${WEEKDAYS[target]}`);
    }
  }
  // N 天後 / in N days
  const later = /^(\d{1,3})\s*天後$|^in (\d{1,3}) days?$/.exec(q);
  if (later) {
    const days = Number(later[1] ?? later[2]);
    push(addDays(today, days), `${days} 天後`);
  }
  // 2026-11-09, 2026/11/9, 11/9, 11-9
  const full = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(q);
  const short = /^(\d{1,2})[-/.](\d{1,2})$/.exec(q);
  const parts = full
    ? [Number(full[1]), Number(full[2]), Number(full[3])]
    : short
      ? [today.getFullYear(), Number(short[1]), Number(short[2])]
      : null;
  if (parts) {
    const value = `${parts[0]}-${pad(parts[1])}-${pad(parts[2])}`;
    if (isValidDay(value)) {
      const [y, m, d] = parts;
      push(new Date(y, m - 1, d), formatDay(value, today));
    }
  }
  return result;
}

/** 今天／明天／昨天, else 11月9日 (this year) or 2027年1月3日. */
export function formatDay(value: string, today = new Date()) {
  if (!isValidDay(value)) return value;
  const [y, m, d] = value.split('-').map(Number);
  const relative: Record<string, string> = {
    [dayString(today)]: '今天',
    [dayString(addDays(today, 1))]: '明天',
    [dayString(addDays(today, -1))]: '昨天',
  };
  return (
    relative[value] ??
    (y === today.getFullYear() ? `${m}月${d}日` : `${y}年${m}月${d}日`)
  );
}

/** The Blog cannot say "today"; it always shows the full date. */
export function formatDayAbsolute(value: string) {
  if (!isValidDay(value)) return value;
  const [y, m, d] = value.split('-').map(Number);
  return `${y}年${m}月${d}日`;
}

const DATE_WORDS = [
  '今天',
  '明天',
  '昨天',
  '後天',
  '下週',
  '下周',
  '下星期',
  '週',
  '周',
  '星期',
  'today',
  'tomorrow',
  'yesterday',
  'next ',
  'this ',
  'in ',
  ...EN_WEEKDAYS,
];
/** True while the query may still turn into a date as the user types. */
export function couldBeDate(query: string, today = new Date()) {
  const q = query.trim().toLowerCase();
  if (!q || dateOptions(q, today).length) return true;
  if (
    DATE_WORDS.some((word) => word.startsWith(q) || q.startsWith(word.trim()))
  )
    return true;
  return /^\d[\d/.-]*$|^\d{1,3}\s*天?$/.test(q);
}
