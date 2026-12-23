// Words that don't tell two payees apart: 全家便利商店 is 全家.
const NOISE =
  /股份有限公司|有限公司|公司|便利商店|超市|門市|分店|[\s\p{P}\p{S}]|店$/gu;
const key = (name: string) => name.toLowerCase().replace(NOISE, '');

/**
 * Pairs of payees that are probably the same place, the less used one first
 * (to merge into the other): equal once the noise words are gone, or one is
 * the start of the other (全家 / 全家信義店).
 */
export function likelyDuplicates<T extends { payee: string; uses: number }>(
  payees: T[]
) {
  const pairs: { from: T; to: T }[] = [];
  const used = new Set<string>();
  const sorted = [...payees].sort((a, b) => b.uses - a.uses);
  for (const to of sorted) {
    const a = key(to.payee);
    if (a.length < 2 || used.has(to.payee)) continue;
    for (const from of sorted) {
      if (from === to || used.has(from.payee) || from.uses > to.uses) continue;
      const b = key(from.payee);
      if (b.length >= 2 && (a === b || b.startsWith(a) || a.startsWith(b))) {
        pairs.push({ from, to });
        used.add(from.payee);
      }
    }
  }
  return pairs;
}
