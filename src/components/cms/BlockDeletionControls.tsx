import { useYooptaEditor } from '@yoopta/editor';
import { DragHandle, FloatingBlockActions, SelectionBox } from '@yoopta/ui';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  FilePlus,
  GripVertical,
  MoreHorizontal,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { type MouseEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Editor, Node as SlateNode } from 'slate';
import { NOTE_COLOR_LABELS, NOTE_COLORS } from '../../lib/note-colors';
import {
  CONVERTIBLE,
  convertBlock,
  TURN_INTO,
  type TurnInto,
} from './block-convert';
import { copyText } from './browser-utils';
import {
  clearEditorBlockSelection,
  deleteEditorBlocks,
  handleEditorDelete,
  selectEditorBlock,
} from './editor-deletion';
import { setColor } from './text-format';
import { TouchBlockDrag } from './touch-block-drag';
import {
  movePickedBlocks,
  pickAllBlocks,
  useTouchBlockSelection,
} from './touch-block-selection';
import '../../styles/cms-native-selection.css';

/** Opens the block menu for `detail.blockId` at `detail.x/y`. */
export const OPEN_BLOCK_MENU_EVENT = 'cms:open-block-menu';
export type BlockMenuRequest = { blockId: string; x: number; y: number };

/** Phones hide the floating handles; use a separate gutter, never text long-press. */
export function TouchBlockMenu({ blockId }: { blockId: string }) {
  const editor = useYooptaEditor();
  if (editor.readOnly) return null;
  return (
    <button
      type="button"
      contentEditable={false}
      className="cms-touch-block-menu"
      aria-label="區塊選單"
      aria-haspopup="menu"
      onPointerDown={(event) => {
        if (event.pointerType === 'touch' || event.pointerType === 'pen')
          event.preventDefault();
        event.stopPropagation();
      }}
      onMouseDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onClick={(event) => {
        event.stopPropagation();
        if (editor.readOnly || !editor.getEditorValue()[blockId]) return;
        selectEditorBlock(editor, blockId);
        const rect = event.currentTarget.getBoundingClientRect();
        window.dispatchEvent(
          new CustomEvent<BlockMenuRequest>(OPEN_BLOCK_MENU_EVENT, {
            detail: { blockId, x: rect.left, y: rect.bottom + 4 },
          })
        );
      }}
    >
      <MoreHorizontal size={18} aria-hidden="true" />
    </button>
  );
}

export function BlockDeletionControls({
  onAddBelow,
  getSource,
  onAi,
  onMoveToPage,
}: {
  /** Inserts a block after `blockId` and starts the slash menu there. */
  onAddBelow: (blockId: string) => void;
  /** MDX of the given blocks, in document order. */
  getSource?: (ids: string[]) => string;
  /** Opens inline AI with exactly these selected blocks as its target. */
  onAi?: (ids: string[]) => void;
  /** Moves the blocks into a new child page, leaving a link behind. */
  onMoveToPage?: (ids: string[]) => Promise<void>;
}) {
  const editor = useYooptaEditor();
  const picking = useTouchBlockSelection(editor);
  const [selectionRoot, setSelectionRoot] = useState<HTMLElement | null>(null);
  useEffect(
    () =>
      setSelectionRoot(
        editor.refElement?.closest<HTMLElement>('.cms-context-surface') ?? null
      ),
    [editor]
  );
  const [current, setSelected] = useState<string[]>([]);
  /**
   * The editor clears its block selection when it loses focus, which using
   * the bar's menus does. The ids are held from the first press on the bar
   * until the user clicks anywhere else.
   */
  const [held, setHeld] = useState<string[] | null>(null);
  const selected = picking.ids ?? held ?? current;
  const [copied, setCopied] = useState(false);
  const allPicked =
    selected.length === Object.keys(editor.getEditorValue()).length;
  const copyPlain = async () => {
    const value = editor.getEditorValue();
    const text = [...selected]
      .sort((a, b) => (value[a]?.meta.order ?? 0) - (value[b]?.meta.order ?? 0))
      .map((id) =>
        (editor.blockEditorsMap[id]?.children ?? [])
          .map((node) => SlateNode.string(node))
          .join('\n')
      )
      .join('\n');
    await copyText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!held) return;
    const release = (event: PointerEvent) => {
      if (!bar.current?.contains(event.target as Node)) setHeld(null);
    };
    document.addEventListener('pointerdown', release, true);
    return () => document.removeEventListener('pointerdown', release, true);
  }, [held]);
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
    // Focus entering another block's text ends a block selection, as a
    // click does on desktop. On touch the tap reaches no mousedown that
    // clears it, so a block selected for its ⋮⋮ menu stayed selected and
    // the next Enter split that block instead of the one being typed in.
    const focusin = (event: FocusEvent) => {
      if (!editor.path.selected?.length) return;
      const target = event.target instanceof Element ? event.target : null;
      const id = target
        ?.closest('[data-yoopta-block-id]')
        ?.getAttribute('data-yoopta-block-id');
      const block = id ? editor.getEditorValue()[id] : undefined;
      if (!block || editor.path.selected.includes(block.meta.order)) return;
      editor.setPath({ current: block.meta.order, selected: null });
    };
    document.addEventListener('focusin', focusin, true);
    return () => document.removeEventListener('focusin', focusin, true);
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
      <TouchBlockDrag editor={editor} />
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
                  {/* Click opens the block menu; dragging moves the block(s). */}
                  <DragHandle blockId={blockId} asChild>
                    <FloatingBlockActions.Button
                      title="拖曳以移動（觸控請長按）；點擊開啟區塊選單；Shift+點擊延伸選取"
                      aria-description="觸控長按後拖曳，放開以移動；短點可開啟區塊選單"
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
                        const rect =
                          event.currentTarget.getBoundingClientRect();
                        window.dispatchEvent(
                          new CustomEvent<BlockMenuRequest>(
                            OPEN_BLOCK_MENU_EVENT,
                            {
                              detail: {
                                blockId,
                                x: rect.right + 4,
                                y: rect.top,
                              },
                            }
                          )
                        );
                      }}
                    >
                      <GripVertical size={16} />
                    </FloatingBlockActions.Button>
                  </DragHandle>
                </>
              )
            }
          </FloatingBlockActions>
        </>,
        document.body
      )}
      {picking.markers}
      {(picking.ids !== null || !!selected.length) &&
        createPortal(
          <div
            ref={bar}
            className="cms-block-selection-tools cms-workspace-surface"
            role="group"
            aria-label="已選取區塊"
            data-picking={picking.ids !== null}
            onPointerDownCapture={() => {
              if (current.length) setHeld(current);
            }}
            onMouseDown={(event) => {
              // Portal events still bubble through the React tree; the editor's
              // "click below the last block" would add an empty paragraph.
              event.stopPropagation();
              // Buttons keep the editor focused; menus need focus to open.
              if (!(event.target instanceof HTMLSelectElement))
                event.preventDefault();
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                setHeld(null);
                picking.cancel();
                clearEditorBlockSelection(editor);
              } else handleEditorDelete(event, editor);
            }}
          >
            <span>已選取 {selected.length} 個區塊</span>
            {picking.ids !== null && (
              <span className="cms-pick-hint">點選區塊以加入或取消選取</span>
            )}
            <button
              type="button"
              className="cms-pick-primary"
              onClick={() => {
                if (!allPicked) return pickAllBlocks(editor);
                setHeld(null);
                picking.cancel();
                clearEditorBlockSelection(editor);
              }}
            >
              {allPicked ? '取消全選' : '全選'}
            </button>
            <button
              type="button"
              className="cms-pick-primary"
              disabled={!selected.length}
              onClick={() => void copyPlain()}
            >
              <Copy size={15} />
              {copied ? '已複製' : '複製'}
            </button>
            {picking.ids !== null && (
              <button type="button" onClick={picking.extend}>
                延伸到下一段（整段）
              </button>
            )}
            {getSource && (
              <button
                type="button"
                disabled={!selected.length}
                onClick={() => void copyText(getSource(selected))}
              >
                <Copy size={15} />
                複製為 MDX
              </button>
            )}
            {onAi && (
              <button
                type="button"
                disabled={!selected.length}
                onClick={() => {
                  const ids = [...selected];
                  onAi(ids);
                  setHeld(null);
                  picking.cancel();
                  clearEditorBlockSelection(editor);
                }}
              >
                <Sparkles size={15} />問 AI（所選區塊）
              </button>
            )}
            {onMoveToPage && (
              <button
                type="button"
                disabled={!selected.length}
                onClick={() => {
                  const ids = selected;
                  setHeld(null);
                  picking.cancel();
                  void onMoveToPage(ids);
                }}
              >
                <FilePlus size={15} />
                移成新頁面
              </button>
            )}
            <select
              aria-label="轉換所選區塊"
              disabled={!selected.length}
              value=""
              onChange={(event) => {
                const type = event.target.value as TurnInto;
                if (!type) return;
                editor.batchOperations(() => {
                  for (const id of selected)
                    if (
                      CONVERTIBLE.has(editor.getEditorValue()[id]?.type ?? '')
                    )
                      convertBlock(editor, id, type);
                });
                if (picking.ids !== null) {
                  setHeld(null);
                  picking.cancel();
                  clearEditorBlockSelection(editor);
                }
              }}
            >
              <option value="">轉換成…</option>
              {TURN_INTO.filter((item) => item.type !== 'Code').map((item) => (
                <option key={item.type} value={item.type}>
                  {item.label}
                </option>
              ))}
            </select>
            <select
              aria-label="所選區塊的文字顏色"
              disabled={!selected.length}
              value=""
              onChange={(event) => {
                const value = event.target.value;
                if (!value) return;
                const color = value === 'default' ? '' : value;
                // Applies to all text of each block, like Notion's block color.
                for (const id of selected) {
                  const slate = editor.blockEditorsMap[id];
                  if (slate)
                    setColor(slate, Editor.range(slate, []), 'color', color);
                }
              }}
            >
              <option value="">文字顏色…</option>
              <option value="default">預設</option>
              {NOTE_COLORS.map((color) => (
                <option key={color} value={color}>
                  {NOTE_COLOR_LABELS[color]}
                </option>
              ))}
            </select>
            {picking.ids !== null &&
              ([-1, 1] as const).map((direction) => {
                const orders = selected
                  .map((id) => editor.getEditorValue()[id]?.meta.order)
                  .filter((order): order is number => order !== undefined);
                const blocked =
                  !orders.length ||
                  (direction < 0
                    ? Math.min(...orders) === 0
                    : Math.max(...orders) ===
                      Object.keys(editor.getEditorValue()).length - 1);
                return (
                  <button
                    key={direction}
                    type="button"
                    disabled={blocked}
                    onClick={() =>
                      movePickedBlocks(editor, selected, direction)
                    }
                  >
                    {direction < 0 ? (
                      <ArrowUp size={15} />
                    ) : (
                      <ArrowDown size={15} />
                    )}
                    {direction < 0 ? '上移所選區塊' : '下移所選區塊'}
                  </button>
                );
              })}
            <button
              type="button"
              className="danger"
              disabled={!selected.length}
              onClick={() => {
                setHeld(null);
                picking.cancel();
                deleteEditorBlocks(editor, selected);
              }}
            >
              <Trash2 size={15} />
              刪除所選區塊
            </button>
            <button
              type="button"
              className="cms-pick-done"
              aria-label="取消區塊選取"
              onClick={() => {
                setHeld(null);
                picking.cancel();
                clearEditorBlockSelection(editor);
              }}
            >
              <X size={15} />
              <span className="cms-pick-done-label">完成</span>
            </button>
          </div>,
          document.body
        )}
    </>
  );
}
