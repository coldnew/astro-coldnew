import { lineDiff } from './line-diff';

/** Map a UTF-16 caret through changed lines, retaining its column in unchanged text. */
export function refreshedOffset(
  before: string,
  after: string,
  position: number
) {
  const offset = Math.max(0, Math.min(position, before.length));
  let from = 0;
  let to = 0;
  const lines = lineDiff(before, after, 500);
  for (let index = 0; index < lines.length; ) {
    const line = lines[index];
    if (line.kind === 'same') {
      const length = Math.min(line.text.length + 1, before.length - from);
      if (offset < from + length)
        return Math.min(to + offset - from, after.length);
      from += length;
      to += Math.min(line.text.length + 1, after.length - to);
      index++;
      continue;
    }
    const oldStart = from;
    const newStart = to;
    while (index < lines.length && lines[index].kind !== 'same') {
      const changed = lines[index++];
      if (changed.kind === 'removed')
        from += Math.min(changed.text.length + 1, before.length - from);
      else to += Math.min(changed.text.length + 1, after.length - to);
    }
    if (offset < from) {
      const oldText = before.slice(oldStart, from);
      const newText = after.slice(newStart, to);
      let prefix = 0;
      let suffix = 0;
      while (
        prefix < Math.min(oldText.length, newText.length) &&
        oldText[prefix] === newText[prefix]
      )
        prefix++;
      while (
        suffix < Math.min(oldText.length, newText.length) - prefix &&
        oldText[oldText.length - 1 - suffix] ===
          newText[newText.length - 1 - suffix]
      )
        suffix++;
      const local = offset - oldStart;
      if (local < prefix) return newStart + local;
      if (local >= oldText.length - suffix) return to - (from - offset);
      return (
        newStart + Math.min(local, Math.max(prefix, newText.length - suffix))
      );
    }
  }
  return Math.min(to, after.length);
}

export type RefreshBlock = { type: string; value: unknown };

/** Retain unchanged block identities across insertions before pairing changed blocks. */
export function refreshedBlocks(before: RefreshBlock[], after: RefreshBlock[]) {
  const signature = (block: RefreshBlock) =>
    JSON.stringify(block, (key, value) => (key === 'id' ? undefined : value));
  const lines = lineDiff(
    before.map(signature).join('\n'),
    after.map(signature).join('\n'),
    500
  );
  const matches = new Map<number, number>();
  let from = 0;
  let to = 0;
  for (let index = 0; index < lines.length; ) {
    if (lines[index].kind === 'same') {
      matches.set(from++, to++);
      index++;
      continue;
    }
    const removed: number[] = [];
    const added: number[] = [];
    while (index < lines.length && lines[index].kind !== 'same') {
      if (lines[index++].kind === 'removed') removed.push(from++);
      else added.push(to++);
    }
    for (const old of removed) {
      const candidate = added.findIndex(
        (next) => after[next]?.type === before[old]?.type
      );
      if (candidate >= 0) matches.set(old, added.splice(candidate, 1)[0]);
    }
  }
  return matches;
}
