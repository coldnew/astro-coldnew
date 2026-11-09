import {
  type BaseEditor,
  Editor,
  type Element,
  Node,
  type Path,
  Range,
  Text,
  Transforms,
} from 'slate';

/** Inline marks the MDX adapter can round-trip. */
export const MARKS = ['bold', 'italic', 'strike', 'code', 'underline'] as const;
export type Mark = (typeof MARKS)[number];
/** Color marks hold a Notion color name instead of `true`. */
export const COLOR_MARKS = ['color', 'bg'] as const;
export type ColorMarkName = (typeof COLOR_MARKS)[number];

type LinkNode = Element & { type: 'link'; props?: { url?: string | null } };
const isLink = (node: unknown): node is LinkNode =>
  typeof node === 'object' &&
  node !== null &&
  (node as { type?: unknown }).type === 'link';

const textsIn = (editor: BaseEditor, range: Range) =>
  [...Editor.nodes(editor, { at: range, match: Text.isText })].filter(
    ([node, path]) => {
      // Ignore zero-width edges a selection merely touches.
      const span = Editor.range(editor, path);
      const overlap = Range.intersection(range, span);
      return (
        Boolean(overlap && !Range.isCollapsed(overlap)) &&
        (node as Text).text !== ''
      );
    }
  );

export function isMarkActive(editor: BaseEditor, range: Range, mark: Mark) {
  const texts = textsIn(editor, range);
  return (
    texts.length > 0 &&
    texts.every(([node]) =>
      Boolean((node as unknown as Record<string, unknown>)[mark])
    )
  );
}

/** Applies the mark to every character, or removes it when all already have it. */
export function toggleMark(editor: BaseEditor, range: Range, mark: Mark) {
  if (Range.isCollapsed(range)) return;
  if (isMarkActive(editor, range, mark))
    Transforms.unsetNodes(editor, mark, {
      at: range,
      match: Text.isText,
      split: true,
    });
  else
    Transforms.setNodes(editor, { [mark]: true } as Partial<Text>, {
      at: range,
      match: Text.isText,
      split: true,
    });
}

/** The shared color, '' for the default, null for a mixed selection. */
export function rangeColor(
  editor: BaseEditor,
  range: Range,
  mark: ColorMarkName
): string | null {
  const values = new Set(
    textsIn(editor, range).map(
      ([node]) => (node as unknown as Record<string, unknown>)[mark] ?? ''
    )
  );
  const [only] = values;
  return values.size > 1 ? null : typeof only === 'string' ? only : '';
}

/** Sets a text or background color name, or removes it with ''. */
export function setColor(
  editor: BaseEditor,
  range: Range,
  mark: ColorMarkName,
  value: string
) {
  if (Range.isCollapsed(range)) return;
  if (value)
    Transforms.setNodes(editor, { [mark]: value } as Partial<Text>, {
      at: range,
      match: Text.isText,
      split: true,
    });
  else
    Transforms.unsetNodes(editor, mark, {
      at: range,
      match: Text.isText,
      split: true,
    });
}

export function clearMarks(editor: BaseEditor, range: Range) {
  if (Range.isCollapsed(range)) return;
  Transforms.unsetNodes(editor, [...MARKS, ...COLOR_MARKS], {
    at: range,
    match: Text.isText,
    split: true,
  });
}

/** The link the range sits in or overlaps, if any. */
export function linkInRange(
  editor: BaseEditor,
  range: Range
): { url: string; path: Path } | null {
  for (const [node, path] of Editor.nodes(editor, {
    at: range,
    match: isLink,
  }))
    return { url: String((node as LinkNode).props?.url ?? ''), path };
  return null;
}

/**
 * Turns user input into a link target, or null when it is unsafe or empty.
 * Bare domains get https://; page:, mailto:, #anchors and relative paths pass.
 */
export function normalizeLinkTarget(input: string) {
  const value = input.trim();
  if (!value || /\s/.test(value)) return null;
  if (/^(?:javascript|data|vbscript):/i.test(value)) return null;
  if (/^(?:https?:\/\/|mailto:|page:|#|\/|\.\.?\/)/i.test(value)) return value;
  if (/^[a-z][a-z\d+.-]*:/i.test(value)) return null;
  if (/^[\w-]+(?:\.[\w-]+)+(?:[/:?#].*)?$/.test(value))
    return `https://${value}`;
  return null;
}

/**
 * Links the selected text. Editing inside one existing link updates its URL;
 * otherwise overlapping links are replaced by one link over the selection.
 */
export function setLink(
  editor: BaseEditor,
  range: Range,
  url: string,
  makeLink: (url: string) => Element
) {
  const existing = linkInRange(editor, range);
  if (existing) {
    const span = Editor.range(editor, existing.path);
    const inside =
      Range.includes(span, range.anchor) && Range.includes(span, range.focus);
    if (inside || Range.isCollapsed(range)) {
      const node = Node.get(editor, existing.path) as LinkNode;
      Transforms.setNodes(
        editor,
        { props: { ...node.props, url } } as Partial<Element>,
        { at: existing.path }
      );
      return;
    }
  }
  if (Range.isCollapsed(range)) return;
  Editor.withoutNormalizing(editor, () => {
    const ref = Editor.rangeRef(editor, range, { affinity: 'inward' });
    Transforms.unwrapNodes(editor, { at: range, match: isLink, split: true });
    const current = ref.unref();
    if (current)
      Transforms.wrapNodes(editor, makeLink(url), {
        at: current,
        split: true,
      });
  });
}

export function removeLink(editor: BaseEditor, range: Range) {
  Transforms.unwrapNodes(editor, { at: range, match: isLink, split: false });
}
