import {
  type PluginElementRenderProps,
  type SlateElement,
  useBlockData,
  useYooptaEditor,
} from '@yoopta/editor';
import { useNumberListCount } from '@yoopta/lists';
export function NumberedListItem({
  attributes,
  children,
  blockId,
}: PluginElementRenderProps) {
  const editor = useYooptaEditor();
  const block = useBlockData(blockId);
  const count = useNumberListCount(block);
  const siblings = Object.values(editor.getEditorValue())
    .filter(
      (candidate) =>
        candidate.meta.depth === block.meta.depth &&
        candidate.meta.order <= block.meta.order
    )
    .sort((a, b) => a.meta.order - b.meta.order);
  const first = siblings[Math.max(0, siblings.length - count)];
  const start = Number(
    (first?.value[0] as SlateElement)?.props?.listStart ?? 1
  );
  return (
    <div
      {...attributes}
      className="cms-numbered-item"
      style={{ marginInlineStart: 24 + (block.meta.depth ?? 0) * 24 }}
    >
      <span className="cms-list-marker" contentEditable={false}>
        {start + count - 1}.
      </span>
      <span className="cms-list-text">{children}</span>
    </div>
  );
}

export function BulletedListItem({
  attributes,
  children,
  blockId,
}: PluginElementRenderProps) {
  const block = useBlockData(blockId);
  return (
    <div
      {...attributes}
      className="cms-native-list-item"
      style={{ marginInlineStart: 24 + (block.meta.depth ?? 0) * 24 }}
    >
      <span className="cms-list-marker" contentEditable={false}>
        •
      </span>
      <span className="cms-list-text">{children}</span>
    </div>
  );
}
export function TodoListItem({
  attributes,
  children,
  element,
  blockId,
}: PluginElementRenderProps) {
  const editor = useYooptaEditor();
  const block = useBlockData(blockId);
  const checked = Boolean(element.props?.checked);
  return (
    <div
      {...attributes}
      className={`cms-native-list-item cms-todo-item${checked ? ' is-checked' : ''}`}
      style={{ marginInlineStart: 24 + (block.meta.depth ?? 0) * 24 }}
    >
      <button
        type="button"
        contentEditable={false}
        className="cms-todo-checkbox"
        aria-label={checked ? '標記未完成' : '標記完成'}
        aria-pressed={checked}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => {
          event.stopPropagation();
          editor.updateElement({
            blockId,
            type: 'todo-list',
            props: { ...element.props, checked: !checked },
          });
        }}
      >
        {checked ? '✓' : ''}
      </button>
      <span className="cms-list-text">{children}</span>
    </div>
  );
}
