import { useYooptaEditor } from '@yoopta/editor';
import { FloatingBlockActions, SelectionBox } from '@yoopta/ui';
import { GripVertical, Plus, Trash2, X } from 'lucide-react';
import { type MouseEvent, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  clearEditorBlockSelection,
  deleteEditorBlocks,
  handleEditorDelete,
  selectEditorBlock,
} from './editor-deletion';

/** Opens the block menu for `detail.blockId` at `detail.x/y`. */
export const OPEN_BLOCK_MENU_EVENT = 'cms:open-block-menu';
export type BlockMenuRequest = { blockId: string; x: number; y: number };

export function BlockDeletionControls({
  onAddBelow,
}: {
  /** Inserts a block after `blockId` and starts the slash menu there. */
  onAddBelow: (blockId: string) => void;
}) {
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
          'input,textarea,select,.cm-editor,[role="dialog"],[role="menu"],dialog[open]'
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
                    title="在下方新增區塊"
                    aria-label="在下方新增區塊"
                    onMouseDown={(event: MouseEvent<HTMLButtonElement>) =>
                      event.preventDefault()
                    }
                    onClick={() => onAddBelow(blockId)}
                  >
                    <Plus size={16} />
                  </FloatingBlockActions.Button>
                  <FloatingBlockActions.Button
                    title="區塊選單（也可按右鍵；Shift+點擊延伸選取）"
                    aria-label="區塊選單"
                    aria-haspopup="menu"
                    data-block-target={blockId}
                    onMouseDown={(event: MouseEvent<HTMLButtonElement>) =>
                      event.preventDefault()
                    }
                    onClick={(event: MouseEvent<HTMLButtonElement>) => {
                      // Shift+click extends the block selection instead.
                      if (event.shiftKey) {
                        selectEditorBlock(editor, blockId, true);
                        return;
                      }
                      // Like Notion: the handle selects the block and opens its menu.
                      selectEditorBlock(editor, blockId, false);
                      const rect = event.currentTarget.getBoundingClientRect();
                      window.dispatchEvent(
                        new CustomEvent<BlockMenuRequest>(
                          OPEN_BLOCK_MENU_EVENT,
                          {
                            detail: { blockId, x: rect.right + 4, y: rect.top },
                          }
                        )
                      );
                    }}
                  >
                    <GripVertical size={16} />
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
