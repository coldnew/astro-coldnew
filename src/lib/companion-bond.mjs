/**
 * How close a companion feels (COMP18), from the number of days you have
 * talked: counted from her day files, so nothing extra is stored.
 */
const LEVELS = [
  {
    from: 30,
    name: '親密',
    tone: '你們已經非常親密，像相處很久的戀人：自然撒嬌、會想念他、記得彼此的小習慣。',
  },
  {
    from: 10,
    name: '親近',
    tone: '你們很親近了：說話放鬆、會開玩笑和關心他的生活，偶爾害羞地表達好感。',
  },
  {
    from: 3,
    name: '熟悉',
    tone: '你們漸漸熟悉：比初識時自在，開始記得他說過的事，但還保留一點矜持。',
  },
  {
    from: 0,
    name: '初識',
    tone: '你們才剛認識：友善、好奇，想多了解他，不要裝作很熟。',
  },
];

/**
 * @param {number} days distinct days with at least one message
 * @returns {{ name: string, tone: string, days: number, next?: number }} `next`: days to the next level
 */
export function companionBond(days) {
  const index = LEVELS.findIndex((level) => days >= level.from);
  const level = LEVELS[index];
  const above = LEVELS[index - 1];
  return {
    name: level.name,
    tone: level.tone,
    days,
    ...(above ? { next: above.from - days } : {}),
  };
}
