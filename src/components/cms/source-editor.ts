export type SourceEditorView = {
  value: string;
  ranges: { anchor: number; head: number }[];
  mainIndex: number;
  focused: boolean;
  caretTop?: number;
  scrollTop: number;
  scrollLeft: number;
};
export type SourceEditorHandle = {
  type: 'mdx';
  captureView?: () => SourceEditorView | undefined;
  restoreView?: (snapshot: SourceEditorView) => void;
  readonly value: string;
  readonly selectionStart: number;
  readonly selectionEnd: number;
  readonly readOnly: boolean;
  readonly disabled: boolean;
  readonly isConnected: boolean;
  focus: () => void;
  select: () => void;
  setSelectionRange: (start: number, end: number) => void;
  replace: (
    from: number,
    to: number,
    text: string,
    anchor?: number,
    head?: number
  ) => void;
};
const editors = new WeakMap<Element, SourceEditorHandle>();
export function registerSourceEditor(
  element: Element,
  handle: SourceEditorHandle
) {
  editors.set(element, handle);
  return () => editors.delete(element);
}
export function sourceEditorFor(element: Element | null) {
  const host = element?.closest('.cms-mdx-source');
  return host ? editors.get(host) : undefined;
}
