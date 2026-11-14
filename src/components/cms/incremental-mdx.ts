import type { SlateElement, YooptaContentValue } from '@yoopta/editor';
import { preciseNoteChanges } from '../../lib/note-patch';
import { loadMdx, type MdxSession, saveMdx } from './mdx-adapter';

const supported = new Set([
  'Paragraph',
  'HeadingOne',
  'HeadingTwo',
  'HeadingThree',
  'Code',
  'KnowledgeSource',
]);

/** Fast path for edits contained in independent blocks. Structural/context changes reload normally. */
function plan(
  value: YooptaContentValue,
  session: MdxSession,
  target: string,
  fallback?: (value: YooptaContentValue) => string
) {
  const spans = new Map<string, { start: number; end: number }>();
  const source = saveMdx(value, session, fallback, false, (id, start, end) =>
    spans.set(id, { start, end })
  );
  if (source === target) return { value, session, changed: [] as string[] };
  // Reference definitions and ESM can affect blocks beyond their own source range.
  if (/^\s*(?:import\s|export\s|\[[^\]]+\]:)/m.test(`${source}\n${target}`))
    return undefined;
  const changes = preciseNoteChanges(source, target);
  const groups = new Map<string, typeof changes>();
  for (const change of changes) {
    const match = [...spans].find(
      ([, span]) => change.from >= span.start && change.to <= span.end
    );
    if (!match || !supported.has(value[match[0]].type)) return undefined;
    const group = groups.get(match[0]) ?? [];
    group.push(change);
    groups.set(match[0], group);
  }
  if (groups.size > 16) return undefined;
  const next = { ...value };
  const originals = new Map(session.originals);
  for (const [id, edits] of groups) {
    const span = spans.get(id);
    if (!span) return undefined;
    if (
      value[id].type === 'KnowledgeSource' &&
      (value[id].value[0] as SlateElement | undefined)?.props?.kind !== 'code'
    )
      return undefined;
    const oldRaw = source.slice(span.start, span.end);
    let raw = oldRaw;
    for (const change of [...edits].reverse())
      raw =
        raw.slice(0, change.from - span.start) +
        change.insert +
        raw.slice(change.to - span.start);
    // Local fragment parsing cannot resolve reference links using another block.
    if (
      value[id].type !== 'Code' &&
      value[id].type !== 'KnowledgeSource' &&
      /[[\]{}<>]/.test(oldRaw + raw)
    )
      return undefined;
    const parsed = loadMdx(raw, session.format);
    const blocks = Object.values(parsed.value);
    if (blocks.length !== 1 || blocks[0].type !== value[id].type)
      return undefined;
    const original = originals.get(id);
    const replacement = parsed.session.originals.get(blocks[0].id);
    if (
      !original ||
      !replacement ||
      original.listGroup ||
      replacement.listGroup
    )
      return undefined;
    next[id] = { ...value[id], value: blocks[0].value };
    originals.set(id, {
      ...replacement,
      raw,
      prefix: original.prefix,
      order: original.order,
    });
  }
  const nextSession = { ...session, originals };
  // Exact equality is required; no normalization, missing context or lost source.
  if (saveMdx(next, nextSession, fallback, false) !== target) return undefined;
  return { value: next, session: nextSession, changed: [...groups.keys()] };
}

export function planIncrementalMdx(...args: Parameters<typeof plan>) {
  try {
    return plan(...args);
  } catch {
    return undefined;
  }
}
