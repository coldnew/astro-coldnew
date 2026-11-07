/** @typedef {{type:'text',quote:{exact:string,prefix:string,suffix:string},position:{start:number,end:number},sourceHash:string,occurrences:number}} AnnotationTextTarget */
/** @typedef {{state:'linked',blockIndex:number,start:number,end:number,localStart:number,localEnd:number,context:boolean}|{state:'page'|'missing'|'ambiguous'|'unsupported'}} AnnotationLocation */
import { decodeString } from 'micromark-util-decode-string';
import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { summaryFingerprint } from './page-notes.mjs';

const markdown = unified().use(remarkParse).use(remarkGfm);
const mdx = unified().use(remarkParse).use(remarkGfm).use(remarkMdx);
const inlineContainers = new Set([
  'strong',
  'emphasis',
  'delete',
  'link',
  'linkReference',
]);
const blockContainers = new Set(['root', 'blockquote', 'list', 'listItem']);
const tokens =
  /\\[!-/:-@[-`{-~]|&(?:#(?:\d{1,7}|x[\da-f]{1,6})|[a-z\d]{1,31});|\r\n|[\s\S]/giu;
const chars = (value) => Array.from(value);

/** Collapse whitespace without Unicode compatibility folding; keep both ends mapped. */
function normalizeUnits(input) {
  const output = [];
  for (const unit of input) {
    const char = /\s/u.test(unit.char) ? ' ' : unit.char;
    const previous = output.at(-1);
    if (char === ' ' && previous?.char === ' ') {
      previous.end = unit.end;
      previous.sourceEnd = unit.sourceEnd;
    } else output.push({ ...unit, char });
  }
  if (output[0]?.char === ' ') output.shift();
  if (output.at(-1)?.char === ' ') output.pop();
  return output;
}
function textUnits(node, path, source) {
  const start = node.position?.start.offset,
    end = node.position?.end.offset;
  if (start === undefined || end === undefined) return undefined;
  let raw = source.slice(start, end),
    base = start;
  if (node.type === 'inlineCode') {
    const fence = /^`+/.exec(raw)?.[0];
    if (!fence || !raw.endsWith(fence)) return undefined;
    raw = raw.slice(fence.length, -fence.length);
    base += fence.length;
    // CommonMark removes one padding space on each side, except all-space code.
    const normalized = raw.replace(/\r\n|[\r\n]/g, ' ');
    if (
      normalized.startsWith(' ') &&
      normalized.endsWith(' ') &&
      /[^ ]/.test(normalized)
    ) {
      // Keep raw offsets even if the padding is a newline.
      const leading = raw.startsWith('\r\n') ? 2 : 1;
      const trailing = raw.endsWith('\r\n') ? 2 : 1;
      base += leading;
      raw = raw.slice(leading, -trailing);
    }
  }
  let offset = 0;
  const output = [];
  for (const match of raw.matchAll(tokens)) {
    const token = match[0];
    const decoded =
      node.type === 'inlineCode'
        ? token.replace(/\r\n|[\r\n]/g, ' ')
        : decodeString(token)
            .replace(/\r\n|\r/g, '\n')
            .replace(/\0/g, '\ufffd');
    for (const char of chars(decoded)) {
      output.push({
        char,
        sourceStart: base + match.index,
        sourceEnd: base + match.index + token.length,
        start: { path, offset },
        end: { path, offset: offset + char.length },
      });
      offset += char.length;
    }
  }
  // Never publish or decorate a guessed mapping when parsing disagrees.
  return output.map((unit) => unit.char).join('') === node.value
    ? output
    : undefined;
}
function projectBlock(node, path, source) {
  const units = [];
  function walk(value, leafPath) {
    if (value.type === 'text' || value.type === 'inlineCode') {
      const mapped = textUnits(value, leafPath, source);
      if (!mapped) return false;
      units.push(...mapped);
      return true;
    }
    if (value.type === 'break') {
      units.push({
        char: ' ',
        sourceStart: value.position.start.offset,
        sourceEnd: value.position.end.offset,
        start: { path: leafPath, offset: 0 },
        end: { path: leafPath, offset: 0 },
      });
      return true;
    }
    if (!inlineContainers.has(value.type)) return false;
    return value.children.every((child, index) =>
      walk(child, [...leafPath, index])
    );
  }
  if (!node.children.every((child, index) => walk(child, [...path, index])))
    return undefined;
  const normalized = normalizeUnits(units);
  if (!normalized.length) return undefined;
  return {
    type: node.type,
    path,
    sourceStart: node.position.start.offset,
    sourceEnd: node.position.end.offset,
    units: normalized,
    text: normalized.map((unit) => unit.char).join(''),
  };
}
/** Positions are Unicode code points in this projection, never UTF-16 or MDX bytes. */
export function projectAnnotationText(source, format = 'mdx') {
  let tree;
  try {
    tree = (format === 'md' ? markdown : mdx).parse(source);
  } catch {
    return {
      sourceLength: source.length,
      valid: false,
      sourceHash: summaryFingerprint(source),
      blocks: [],
      text: '',
    };
  }
  const blocks = [];
  function visit(node, path) {
    if (node.type === 'paragraph' || node.type === 'heading') {
      const block = projectBlock(node, path, source);
      if (block) blocks.push(block);
    } else if (blockContainers.has(node.type))
      node.children.forEach((child, index) => {
        visit(child, [...path, index]);
      });
  }
  visit(tree, []);
  let position = 0;
  for (const block of blocks) {
    block.start = position;
    block.end = position + block.units.length;
    position = block.end + 1;
  }
  return {
    sourceLength: source.length,
    valid: true,
    sourceHash: summaryFingerprint(source),
    blocks,
    text: blocks.map((block) => block.text).join('\n'),
  };
}
function candidates(projection, quote) {
  const found = [];
  for (const [blockIndex, block] of projection.blocks.entries()) {
    let from = 0;
    while (from <= block.text.length) {
      const index = block.text.indexOf(quote.exact, from);
      if (index < 0) break;
      const localStart = chars(block.text.slice(0, index)).length;
      const localEnd = localStart + chars(quote.exact).length;
      const before = chars(block.text).slice(0, localStart).join('');
      const after = chars(block.text).slice(localEnd).join('');
      found.push({
        blockIndex,
        start: block.start + localStart,
        end: block.start + localEnd,
        localStart,
        localEnd,
        context:
          (!quote.prefix || before.endsWith(quote.prefix)) &&
          (!quote.suffix || after.startsWith(quote.suffix)),
      });
      from = index + 1;
    }
  }
  return found;
}
/** @returns {AnnotationTextTarget} */
export function createTextTarget(projection, start, end) {
  if (
    !projection.valid ||
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start >= end
  )
    throw new Error('請選取可辨識的正文文字');
  const block = projection.blocks.find(
    (block) => start >= block.start && end <= block.end
  );
  if (!block) throw new Error('目前請在同一段落或標題內選取文字');
  const text = chars(block.text);
  let from = start - block.start,
    to = end - block.start;
  while (text[from] === ' ') from++;
  while (text[to - 1] === ' ') to--;
  if (from >= to) throw new Error('空白不能作為批注目標');
  const quote = {
    exact: text.slice(from, to).join(''),
    prefix: text.slice(Math.max(0, from - 32), from).join(''),
    suffix: text.slice(to, to + 32).join(''),
  };
  return {
    type: 'text',
    quote,
    position: { start: block.start + from, end: block.start + to },
    sourceHash: projection.sourceHash,
    occurrences: candidates(projection, quote).filter((item) => item.context)
      .length,
  };
}
export function targetFromSourceRange(projection, start, end) {
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end > projection.sourceLength ||
    start >= end
  )
    throw new Error('請先選取有效的正文文字');
  const overlapping = projection.blocks.filter(
    (block) => start < block.sourceEnd && end > block.sourceStart
  );
  if (overlapping.length !== 1)
    throw new Error('目前請在同一段落或標題內選取文字');
  const block = overlapping[0];
  const indexes = block.units.flatMap((unit, index) =>
    unit.sourceStart < end && unit.sourceEnd > start ? [index] : []
  );
  if (!indexes.length) throw new Error('選取內容不是可批注的正文文字');
  const first = block.units[indexes[0]],
    last = block.units[indexes.at(-1)];
  if (start > first.sourceStart || end < last.sourceEnd)
    throw new Error('請選取完整字元，不能只選取跳脫或字元參照的一部分');
  return createTextTarget(
    projection,
    block.start + indexes[0],
    block.start + indexes.at(-1) + 1
  );
}
/** Bridge a transient editor block to an AST source span, not to a persisted block ID. */
export function targetFromEditorRange(
  projection,
  { sourceStart, sourceEnd, text, start, end }
) {
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end > text.length ||
    start >= end
  )
    throw new Error('請先選取有效的正文文字');
  const block = projection.blocks.find(
    (item) => item.sourceStart === sourceStart && item.sourceEnd === sourceEnd
  );
  if (!block) throw new Error('此區塊尚未支援文字批注，可先加入整頁備忘');
  let offset = 0;
  const raw = chars(text).map((char) => {
    const begin = offset;
    offset += char.length;
    return { char, sourceStart: begin, sourceEnd: offset, start: {}, end: {} };
  });
  const normalized = normalizeUnits(raw);
  if (normalized.map((unit) => unit.char).join('') !== block.text)
    throw new Error('區塊內容已變更，請先同步正文再選取');
  const selected = normalized.flatMap((unit, index) =>
    unit.sourceStart < end && unit.sourceEnd > start ? [index] : []
  );
  if (
    !selected.length ||
    start > normalized[selected[0]].sourceStart ||
    end < normalized[selected.at(-1)].sourceEnd
  )
    throw new Error('請選取完整的正文文字');
  return createTextTarget(
    projection,
    block.start + selected[0],
    block.start + selected.at(-1) + 1
  );
}
/** @returns {AnnotationLocation} */
export function resolveAnnotationTarget(projection, target) {
  if (target === undefined || target?.type === 'page') return { state: 'page' };
  if (
    !projection.valid ||
    target?.type !== 'text' ||
    typeof target.quote?.exact !== 'string' ||
    !target.quote.exact
  )
    return { state: 'unsupported' };
  const found = candidates(projection, target.quote);
  if (
    target.sourceHash === projection.sourceHash &&
    Number.isInteger(target.position?.start)
  ) {
    const exact = found.find(
      (item) =>
        item.start === target.position.start && item.end === target.position.end
    );
    if (exact) return { state: 'linked', ...exact };
  }
  const contextual = found.filter((item) => item.context);
  if (
    contextual.length > 1 ||
    ((target.occurrences ?? 0) > 1 &&
      !target.quote.prefix &&
      !target.quote.suffix &&
      projection.sourceHash !== target.sourceHash)
  )
    return { state: 'ambiguous' };
  if (contextual.length !== 1)
    return { state: found.length > 1 ? 'ambiguous' : 'missing' };
  return { state: 'linked', ...contextual[0] };
}

/** Map a resolved normalized range back to an editor's unformatted UTF-16 string. */
export function editorOffsetsForTarget(projection, target, text) {
  const resolved = resolveAnnotationTarget(projection, target);
  if (resolved.state !== 'linked') return undefined;
  const block = projection.blocks[resolved.blockIndex];
  let offset = 0;
  const units = normalizeUnits(
    chars(text).map((char) => {
      const start = offset;
      offset += char.length;
      return {
        char,
        sourceStart: start,
        sourceEnd: offset,
        start: {},
        end: {},
      };
    })
  );
  if (units.map((unit) => unit.char).join('') !== block.text) return undefined;
  return {
    start: units[resolved.localStart].sourceStart,
    end: units[resolved.localEnd - 1].sourceEnd,
    blockIndex: resolved.blockIndex,
  };
}
