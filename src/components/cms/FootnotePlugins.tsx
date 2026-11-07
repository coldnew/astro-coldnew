import {
  type PluginElementRenderProps,
  useYooptaEditor,
  type YooEditor,
  YooptaPlugin,
} from '@yoopta/editor';

const textOf = (node: unknown): string =>
  node && typeof node === 'object'
    ? 'text' in node
      ? String((node as { text: unknown }).text)
      : ((node as { children?: unknown[] }).children ?? []).map(textOf).join('')
    : '';

/** Footnote definitions in the page, by label. */
export function footnoteTexts(editor: YooEditor) {
  const texts = new Map<string, string>();
  for (const block of Object.values(editor.getEditorValue()))
    if (block.type === 'KnowledgeFootnote') {
      const root = block.value[0] as { props?: { label?: string } };
      texts.set(String(root.props?.label ?? ''), textOf(root).trim());
    }
  return texts;
}

/** The next free numeric label: one more than the largest used. */
export function nextFootnoteLabel(editor: YooEditor) {
  let largest = 0;
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const element = node as {
      type?: string;
      props?: { label?: string };
      children?: unknown[];
    };
    if (
      element.type === 'footnote-ref' ||
      element.type === 'knowledge-footnote'
    ) {
      const value = Number(element.props?.label);
      if (Number.isInteger(value)) largest = Math.max(largest, value);
    }
    for (const child of element.children ?? []) visit(child);
  };
  for (const block of Object.values(editor.getEditorValue()))
    for (const element of block.value) visit(element);
  return String(largest + 1);
}

function FootnoteRef({
  attributes,
  children,
  element,
}: PluginElementRenderProps) {
  const editor = useYooptaEditor();
  const label = String(element.props?.label ?? '');
  const text = footnoteTexts(editor).get(label);
  return (
    <sup
      {...attributes}
      className="note-footnote-ref"
      data-footnote={label}
      title={text || `註腳 ${label}（尚無內容）`}
    >
      <span contentEditable={false}>[{label}]</span>
      {children}
    </sup>
  );
}

function FootnoteDefinition({
  attributes,
  children,
  element,
}: PluginElementRenderProps) {
  const label = String(element.props?.label ?? '');
  return (
    <div {...attributes} className="note-footnote" data-footnote-def={label}>
      <span className="note-footnote-label" contentEditable={false}>
        {label}.
      </span>
      <span className="note-footnote-text">{children}</span>
    </div>
  );
}

export const FootnoteReference = new YooptaPlugin<{ 'footnote-ref': never }>({
  type: 'FootnoteReference',
  elements: {
    'footnote-ref': {
      render: FootnoteRef,
      props: { nodeType: 'inlineVoid', identifier: '', label: '' },
    },
  },
  options: { display: { title: '註腳', description: '註腳參照' } },
} as never);

export const KnowledgeFootnote = new YooptaPlugin<{
  'knowledge-footnote': never;
}>({
  type: 'KnowledgeFootnote',
  elements: {
    'knowledge-footnote': {
      asRoot: true,
      render: FootnoteDefinition,
      props: { identifier: '', label: '' },
    },
  },
  options: { display: { title: '註腳內容', description: '[^1]: …' } },
} as never);
