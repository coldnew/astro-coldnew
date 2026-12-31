/** Whole days from `from` to `to`, both `YYYY-MM-DD`. */
function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

function byHour(hour: number) {
  if (hour >= 5 && hour < 11) return ['早安！', '今天有什麼計畫？'];
  if (hour >= 11 && hour < 14) return ['午安！', '吃飯了嗎？'];
  if (hour >= 14 && hour < 18) return ['下午好！', '今天還順利嗎？'];
  if (hour >= 18 && hour < 23) return ['晚上好！', '今天過得怎樣？'];
  return ['這麼晚還沒睡？', '別太累，早點休息喔。'];
}

/**
 * What a companion says when you open the app: the time of day and how long
 * since you last talked. Local and instant, so it also works offline.
 */
export function companionGreeting({
  name,
  now,
  today,
  days,
  lastAt,
}: {
  name: string;
  now: Date;
  /** The companion's day (`YYYY-MM-DD`, the diary's day boundary). */
  today: string;
  /** Days with conversation, any order. */
  days: string[];
  /** When the last message of today was sent, if any. */
  lastAt?: string;
}) {
  const [hello, ask] = byHour(now.getHours());
  const before = days.filter((day) => day < today).sort();
  const lastDay = lastAt ? today : before.at(-1);
  if (!lastDay) return `${hello}初次見面，我是${name}。${ask}`;
  if (lastAt) {
    const hours = (now.getTime() - Date.parse(lastAt)) / 3_600_000;
    return hours >= 3 ? `又見面了。${ask}` : '';
  }
  const gap = daysBetween(lastDay, today);
  if (gap >= 7) return `${hello}好久不見，都 ${gap} 天沒聊了。${ask}`;
  if (gap >= 2) return `${hello}${gap} 天沒見了呢。${ask}`;
  return `${hello}${ask}`;
}
