import type { YooEditor } from '@yoopta/editor';
import {
  Copy,
  CopyPlus,
  CornerDownLeft,
  Redo2,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Editor as SlateEditor,
  type Range as SlateRange,
  Transforms as SlateTransforms,
} from 'slate';
import { captureBlockRange } from './ai-scope';
import { copyText } from './browser-utils';
import { deleteEditorBlocks, deleteEditorImage } from './editor-deletion';

type Menu = {
  x: number;
  y: number;
  blockId: string;
  selectedText: string;
  range?: SlateRange;
  imageId?: string;
};
export function EditorContextMenu({
  editor,
  children,
  getBlockSource,
  onAi,
}: {
  editor: YooEditor;
  children: ReactNode;
  getBlockSource: (id: string) => string;
  onAi: (scope: {
    blockId: string;
    selectedText: string;
    range?: SlateRange;
  }) => void;
}) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const [error, setError] = useState('');
  const panel = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const previousSelection = useRef<Range | null>(null);
  const touch = useRef<{ timer: number; x: number; y: number } | null>(null);
  const longPressed = useRef(false);
  const cancelTouch = useCallback(() => {
    if (touch.current) window.clearTimeout(touch.current.timer);
    touch.current = null;
  }, []);
  useEffect(() => () => cancelTouch(), [cancelTouch]);
  const close = (restore = true) => {
    setMenu(null);
    if (restore) {
      previousFocus.current?.focus({ preventScroll: true });
      const range = previousSelection.current;
      if (range?.startContainer.isConnected && range.endContainer.isConnected) {
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
    }
  };
  useLayoutEffect(() => {
    if (!menu || !panel.current) return;
    const rect = panel.current.getBoundingClientRect();
    setPosition({
      left: Math.max(8, Math.min(menu.x, innerWidth - rect.width - 8)),
      top: Math.max(8, Math.min(menu.y, innerHeight - rect.height - 8)),
    });
    panel.current
      .querySelector<HTMLButtonElement>('button:not(:disabled)')
      ?.focus({ preventScroll: true });
  }, [menu]);
  useEffect(() => {
    if (!menu) return;
    const dismiss = (event: Event) => {
      if (!panel.current?.contains(event.target as Node)) setMenu(null);
    };
    const resize = () => setMenu(null);
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', resize);
    };
  }, [menu]);
  const open = (target: Element, x: number, y: number) => {
    if (target.closest('input, textarea, select, a, [role="dialog"]'))
      return false;
    const block = target.closest<HTMLElement>('[data-yoopta-block-id]');
    const blockId = block?.dataset.yooptaBlockId;
    if (!block || !blockId || !editor.getEditorValue()[blockId]) return false;
    const selection = window.getSelection();
    previousSelection.current = selection?.rangeCount
      ? selection.getRangeAt(0).cloneRange()
      : null;
    previousFocus.current =
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
        ? document.activeElement
        : block.querySelector<HTMLElement>('[contenteditable="true"]');
    const selectedText =
      selection?.anchorNode &&
      block.contains(selection.anchorNode) &&
      selection.focusNode &&
      block.contains(selection.focusNode)
        ? selection.toString()
        : '';
    setError('');
    setMenu({
      x,
      y,
      blockId,
      selectedText,
      range: captureBlockRange(editor, blockId, selectedText),
      imageId: target.closest<HTMLElement>('[data-image-id]')?.dataset.imageId,
    });
    return true;
  };
  const run = (action: () => void | Promise<void>) => {
    close();
    Promise.resolve()
      .then(action)
      .catch(() =>
        setError('操作未完成，請重試。複製時請確認瀏覽器允許存取剪貼簿。')
      );
  };
  return (
    <div
      className="cms-context-surface"
      onPointerDown={(event) => {
        cancelTouch();
        longPressed.current = false;
        if (
          event.pointerType !== 'touch' ||
          !event.isPrimary ||
          !(event.target instanceof Element)
        )
          return;
        const target = event.target;
        const { clientX: x, clientY: y } = event;
        touch.current = {
          x,
          y,
          timer: window.setTimeout(() => {
            longPressed.current = open(target, x, y);
            touch.current = null;
          }, 650),
        };
      }}
      onPointerMove={(event) => {
        const start = touch.current;
        if (
          start &&
          Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10
        )
          cancelTouch();
      }}
      onPointerUp={cancelTouch}
      onPointerCancel={cancelTouch}
      onClickCapture={(event) => {
        if (longPressed.current) {
          event.preventDefault();
          event.stopPropagation();
          longPressed.current = false;
        }
      }}
      onContextMenuCapture={(event) => {
        const target =
          event.target instanceof Element
            ? event.target
            : event.target instanceof Node
              ? event.target.parentElement
              : null;
        if (target && open(target, event.clientX, event.clientY)) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onKeyDown={(event) => {
        if (
          (event.shiftKey && event.key === 'F10') ||
          event.key === 'ContextMenu'
        ) {
          if (!(event.target instanceof Element)) return;
          const block = event.target.closest('[data-yoopta-block-id]');
          const rect = block?.getBoundingClientRect();
          if (rect && open(event.target, rect.left + 24, rect.top + 24)) {
            event.preventDefault();
            event.stopPropagation();
          }
        }
      }}
    >
      {children}
      {error && (
        <p className="cms-error" role="alert">
          {error}
        </p>
      )}
      {menu &&
        createPortal(
          <div
            ref={panel}
            className="cms-context-menu"
            role="menu"
            aria-label="區塊操作"
            style={{ left: position.left, top: position.top }}
            onContextMenu={(event) => event.preventDefault()}
            onKeyDown={(event) => {
              const buttons = Array.from(
                panel.current?.querySelectorAll<HTMLButtonElement>(
                  'button:not(:disabled)'
                ) ?? []
              );
              const current = buttons.indexOf(
                document.activeElement as HTMLButtonElement
              );
              if (event.key === 'Escape') {
                event.preventDefault();
                close();
              } else if (event.key === 'Tab') {
                event.preventDefault();
                close();
              } else if (
                ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)
              ) {
                event.preventDefault();
                const index =
                  event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? buttons.length - 1
                      : (current +
                          (event.key === 'ArrowDown' ? 1 : -1) +
                          buttons.length) %
                        buttons.length;
                buttons[index]?.focus();
              }
            }}
          >
            <div className="cms-context-label">區塊操作</div>
            {menu.selectedText && (
              <button
                role="menuitem"
                type="button"
                onClick={() => run(() => copyText(menu.selectedText))}
              >
                <Copy size={16} />
                複製選取文字
              </button>
            )}
            <button
              role="menuitem"
              type="button"
              onClick={() => run(() => copyText(getBlockSource(menu.blockId)))}
            >
              <Copy size={16} />
              複製區塊原始碼
            </button>
            <button
              role="menuitem"
              type="button"
              onClick={() =>
                run(() => {
                  editor.duplicateBlock({ blockId: menu.blockId });
                })
              }
            >
              <CopyPlus size={16} />
              複製區塊
            </button>
            <button
              role="menuitem"
              type="button"
              onClick={() =>
                run(() => {
                  const block = editor.getEditorValue()[menu.blockId];
                  if (block)
                    editor.insertBlock('Paragraph', {
                      at: block.meta.order + 1,
                      focus: true,
                    });
                })
              }
            >
              <CornerDownLeft size={16} />
              在下方新增文字
            </button>
            <button
              role="menuitem"
              type="button"
              onClick={() => run(() => onAi(menu))}
            >
              <Sparkles size={16} />
              AI 助手<span>{menu.selectedText ? '選取文字' : '目前區塊'}</span>
            </button>
            <div className="cms-context-separator" aria-hidden="true" />
            <button
              role="menuitem"
              type="button"
              disabled={!editor.historyStack.undos.length}
              onClick={() => run(() => editor.undo())}
            >
              <Undo2 size={16} />
              撤銷
            </button>
            <button
              role="menuitem"
              type="button"
              disabled={!editor.historyStack.redos.length}
              onClick={() => run(() => editor.redo())}
            >
              <Redo2 size={16} />
              重做
            </button>
            <div className="cms-context-separator" aria-hidden="true" />
            {menu.range && menu.selectedText && (
              <button
                role="menuitem"
                type="button"
                onClick={() =>
                  run(() => {
                    const slate = editor.blockEditorsMap[menu.blockId];
                    if (
                      !slate ||
                      !menu.range ||
                      SlateEditor.string(slate, menu.range) !==
                        menu.selectedText
                    )
                      throw new Error('Selection changed');
                    SlateTransforms.delete(slate, { at: menu.range });
                  })
                }
              >
                刪除選取文字
              </button>
            )}
            {menu.imageId &&
              editor.getEditorValue()[menu.blockId]?.type ===
                'ImageGallery' && (
                <button
                  role="menuitem"
                  type="button"
                  className="cms-context-danger"
                  onClick={() =>
                    run(() =>
                      deleteEditorImage(
                        editor,
                        menu.blockId,
                        menu.imageId ?? ''
                      )
                    )
                  }
                >
                  <Trash2 size={16} />
                  刪除這張圖片
                </button>
              )}
            <button
              role="menuitem"
              type="button"
              className="cms-context-danger"
              onClick={() =>
                run(() => deleteEditorBlocks(editor, [menu.blockId]))
              }
            >
              <Trash2 size={16} />
              {editor.getEditorValue()[menu.blockId]?.type === 'ImageGallery'
                ? '刪除整個圖片群組'
                : '刪除區塊'}
            </button>
          </div>,
          document.body
        )}
    </div>
  );
}
