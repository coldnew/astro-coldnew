import { useYooptaEditor } from '@yoopta/editor';
import { FloatingBlockActions, SelectionBox } from '@yoopta/ui';
import { MousePointer2, Trash2, X } from 'lucide-react';
import { type MouseEvent, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  clearEditorBlockSelection,
  deleteEditorBlocks,
  handleEditorDelete,
  selectEditorBlock,
} from './editor-deletion';

export function BlockDeletionControls() {
  const editor = useYooptaEditor();
  const [selectionRoot, setSelectionRoot] = useState<HTMLElement | null>(null);
  useEffect(
    () =>
      setSelectionRoot(
        editor.refElement?.closest<HTMLElement>('.cms-context-surface') ?? null
      ),
    [editor]
  );
  const [selected, setSelected] = useState<string[]>([]);
  useEffect(() => {
    const update = () =>
      setSelected(
        Object.values(editor.getEditorValue())
          .filter((block) => editor.path.selected?.includes(block.meta.order))
          .map((block) => block.id)
      );
    editor.on('path-change', update);
    editor.on('change', update);
    update();
    return () => {
      editor.off('path-change', update);
      editor.off('change', update);
    };
  }, [editor]);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (!editor.path.selected?.length || event.isComposing) return;
      if (
        event.target instanceof Element &&
        event.target.closest(
          'input,textarea,select,.cm-editor,[role="dialog"],dialog[open]'
        )
      )
        return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        clearEditorBlockSelection(editor);
      } else handleEditorDelete(event, editor);
    };
    document.addEventListener('keydown', keydown, true);
    return () => document.removeEventListener('keydown', keydown, true);
  }, [editor]);
  return (
    <>
      {createPortal(
        <>
          <div className="cms-selection-box-layer">
            <SelectionBox selectionBoxElement={selectionRoot} />
          </div>
          <FloatingBlockActions
            className="cms-workspace-surface cms-block-floating-actions"
            style={{ width: 68 }}
          >
            {({ blockId }: { blockId: string | null }) =>
              blockId && (
                <>
                  <FloatingBlockActions.Button
                    title="選取區塊"
                    data-block-target={blockId}
                    onMouseDown={(event: MouseEvent<HTMLButtonElement>) =>
                      event.preventDefault()
                    }
                    onClick={(event: MouseEvent<HTMLButtonElement>) =>
                      selectEditorBlock(editor, blockId, event.shiftKey)
                    }
                  >
                    <MousePointer2 size={15} />
                  </FloatingBlockActions.Button>
                  <FloatingBlockActions.Button
                    title="刪除區塊"
                    onMouseDown={(event: MouseEvent<HTMLButtonElement>) =>
                      event.preventDefault()
                    }
                    onClick={() => deleteEditorBlocks(editor, [blockId])}
                  >
                    <Trash2 size={15} />
                  </FloatingBlockActions.Button>
                </>
              )
            }
          </FloatingBlockActions>
        </>,
        document.body
      )}
      {!!selected.length &&
        createPortal(
          <div
            className="cms-block-selection-tools cms-workspace-surface"
            role="group"
            aria-label="已選取區塊"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                clearEditorBlockSelection(editor);
              } else handleEditorDelete(event, editor);
            }}
          >
            <span>已選取 {selected.length} 個區塊</span>
            <button
              type="button"
              onClick={() => deleteEditorBlocks(editor, selected)}
            >
              <Trash2 size={15} />
              刪除所選區塊
            </button>
            <button
              type="button"
              aria-label="取消區塊選取"
              onClick={() => clearEditorBlockSelection(editor)}
            >
              <X size={15} />
            </button>
          </div>,
          document.body
        )}
    </>
  );
}
