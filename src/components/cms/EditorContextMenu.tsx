import type { YooEditor } from '@yoopta/editor';
import {
  ArrowDown,
  ArrowUp,
  Bold,
  Code,
  Copy,
  CopyPlus,
  CornerDownLeft,
  FileText,
  FolderGit2,
  Italic,
  Link2,
  Link2Off,
  MousePointer2,
  Redo2,
  RemoveFormatting,
  Repeat2,
  Sparkles,
  Strikethrough,
  Trash2,
  Underline,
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
  type BaseEditor,
  Editor as SlateEditor,
  type Range as SlateRange,
  Transforms as SlateTransforms,
} from 'slate';
import { ReactEditor } from 'slate-react';
import {
  markClass,
  NOTE_COLOR_LABELS,
  NOTE_COLORS,
  type NoteColor,
} from '../../lib/note-colors';
import { captureBlockRange } from './ai-scope';
import {
  type BlockMenuRequest,
  OPEN_BLOCK_MENU_EVENT,
} from './BlockDeletionControls';
import {
  CONVERTIBLE,
  convertBlock,
  TURN_INTO,
  type TurnInto,
} from './block-convert';
import { copyText } from './browser-utils';
import {
  deleteEditorBlocks,
  deleteEditorImage,
  selectEditorBlock,
} from './editor-deletion';
import {
  fetchGitHubCard,
  githubCandidate,
  insertGitHubCard,
} from './github-convert';
import { visibleArea } from './menu-placement';
import {
  type ColorMarkName,
  clearMarks,
  isMarkActive,
  linkInRange,
  type Mark,
  normalizeLinkTarget,
  rangeColor,
  removeLink,
  setColor,
  setLink,
  toggleMark,
} from './text-format';
import { beginBlockPicking, pickAllBlocks } from './touch-block-selection';

const MAC =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = MAC ? '⌘' : 'Ctrl+';
const SHIFT = MAC ? '⇧' : 'Shift+';
// Yoopta's marks plugin already binds these shortcuts; the menu only lists them.
const MARK_ITEMS: [Mark, string, string, typeof Bold][] = [
  ['bold', '粗體', `${MOD}B`, Bold],
  ['italic', '斜體', `${MOD}I`, Italic],
  ['strike', '刪除線', `${MOD}${SHIFT}S`, Strikethrough],
  ['code', '行內程式碼', `${MOD}E`, Code],
  ['underline', '底線', `${MOD}U`, Underline],
];
const normalized = (value: string) => value.normalize('NFKC').toLowerCase();
type LinkPage = { id: string; title: string; detail?: string };
/**
 * Ask the editor menu to edit a link: the current text selection, or a
 * rendered link element (`detail.anchor`), optionally removing it instead.
 */
export const EDIT_LINK_EVENT = 'cms:edit-link';
export type LinkRequest = {
  anchor: HTMLAnchorElement;
  remove?: boolean;
  /** Turn the link to a GitHub repository into a GitHub card. */
  githubCard?: boolean;
};

type Menu = {
  x: number;
  y: number;
  blockId: string;
  selectedText: string;
  range?: SlateRange;
  selectionUnsupported?: boolean;
  imageId?: string;
  /** Showing the link editor instead of the action list. */
  link?: boolean;
  /** "Turn into" choices expanded. */
  turnInto?: boolean;
};
/**
 * Whether a long press here belongs to the system: text a finger can select
 * (including narrow phones, readonly text and native text fields).
 * Block actions have explicit buttons; text never needs a competing timer.
 */
export function leaveLongPressToSystem(target: Element) {
  const editable = target.closest<HTMLElement>('[contenteditable]');
  return Boolean(
    target.closest('input,textarea,.cm-content') ||
      editable?.isContentEditable ||
      (editable?.matches('[data-slate-editor]') &&
        !target.closest('[data-slate-void="true"]'))
  );
}

export function EditorContextMenu({
  editor,
  children,
  getBlockSource,
  onAi,
  onAnnotate,
  xPostUrl,
  onXCard,
  pages = [],
}: {
  editor: YooEditor;
  children: ReactNode;
  pages?: LinkPage[];
  getBlockSource: (id: string) => string;
  onAnnotate?: (scope: {
    blockId: string;
    selectedText: string;
    range?: SlateRange;
    selectionUnsupported?: boolean;
  }) => void;
  onAi: (scope: {
    blockId: string;
    selectedText: string;
    range?: SlateRange;
  }) => void;
  /** The X post a block or selection links to, if any. */
  xPostUrl?: (scope: {
    blockId: string;
    selectedText: string;
    range?: SlateRange;
  }) => string;
  /** 轉為卡片並整理: the X link becomes a card with the AI's notes. */
  onXCard?: (scope: {
    blockId: string;
    selectedText: string;
    range?: SlateRange;
  }) => void;
}) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const touchContext = useRef(false);
  const [position, setPosition] = useState({ left: 0, top: 0, maxHeight: 0 });
  const [error, setError] = useState('');
  const [linkInput, setLinkInput] = useState('');
  const [linkChoice, setLinkChoice] = useState(0);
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
    const place = () => {
      if (!panel.current) return;
      const view = visibleArea();
      const rect = panel.current.getBoundingClientRect();
      const maxHeight = Math.max(0, view.bottom - view.top - 16);
      const height = Math.min(panel.current.scrollHeight + 2, maxHeight);
      setPosition({
        left: Math.max(
          view.left + 8,
          Math.min(menu.x, view.right - rect.width - 8)
        ),
        top: Math.max(view.top + 8, Math.min(menu.y, view.bottom - height - 8)),
        maxHeight,
      });
    };
    place();
    // The link editor starts in its field; the action list on its first item.
    panel.current
      .querySelector<HTMLElement>('input, button:not(:disabled)')
      ?.focus({ preventScroll: true });
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    return () => {
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
    };
  }, [menu]);
  useEffect(() => {
    if (!menu) return;
    const dismiss = (event: Event) => {
      if (!panel.current?.contains(event.target as Node)) setMenu(null);
    };
    // A tap on a block's "…" closes the iOS keyboard, and the page scrolls and
    // resizes back while the menu opens; only later scrolls mean "dismiss".
    const opened = performance.now();
    const settled = () => performance.now() - opened > 700;
    const scroll = (event: Event) => {
      if (settled()) dismiss(event);
    };
    const resize = () => {
      if (settled()) setMenu(null);
    };
    // Esc closes the menu wherever focus is, before the editor's own Esc
    // handling (which would clear a block selection) sees it.
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setMenu(null);
    };
    window.addEventListener('keydown', closeOnEscape, true);
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('keydown', closeOnEscape, true);
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', resize);
    };
  }, [menu]);
  const open = (
    target: Element,
    x: number,
    y: number,
    link = false,
    turnInto = false
  ) => {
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
    const range = captureBlockRange(editor, blockId, selectedText);
    const slate = editor.blockEditorsMap[blockId];
    setLinkInput(slate && range ? (linkInRange(slate, range)?.url ?? '') : '');
    setLinkChoice(0);
    setMenu({
      x,
      y,
      blockId,
      selectedText,
      selectionUnsupported: Boolean(
        selection &&
          !selection.isCollapsed &&
          selection.toString() &&
          !selectedText
      ),
      range,
      imageId: target.closest<HTMLElement>('[data-image-id]')?.dataset.imageId,
      link: link && Boolean(range && selectedText),
      turnInto,
    });
    return true;
  };
  /** Replaces a selected GitHub repository URL with a GitHub card. */
  const toGitHubCard = async (
    blockId: string,
    range: SlateRange | undefined,
    url: string
  ) => {
    const { props, warning } = await fetchGitHubCard(url);
    if (!editor.getEditorValue()[blockId])
      throw new Error('段落已變更，請重新選取網址');
    insertGitHubCard(editor, blockId, range, props);
    if (warning)
      setError(`已建立 GitHub 卡片，但未能讀取 repo 資料：${warning}`);
  };
  const convert = (blockId: string, type: TurnInto) =>
    convertBlock(editor, blockId, type);
  const openRef = useRef(open);
  openRef.current = open;
  /** Opens at the current text selection, e.g. from ⌘K or the toolbar. */
  const openAtSelection = (link: boolean) => {
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return false;
    const node = selection.anchorNode;
    const target = node instanceof Element ? node : node?.parentElement;
    if (!target) return false;
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    return open(target, rect.left, rect.bottom + 6, link);
  };
  const openAtSelectionRef = useRef(openAtSelection);
  openAtSelectionRef.current = openAtSelection;
  /** Selects a whole rendered link so it can be edited or unlinked. */
  const openForLink = (anchor: HTMLAnchorElement, remove: boolean) => {
    const block = anchor.closest<HTMLElement>('[data-yoopta-block-id]');
    const blockId = block?.dataset.yooptaBlockId;
    const slate = blockId ? editor.blockEditorsMap[blockId] : undefined;
    if (!block || !blockId || !slate) return;
    const path = ReactEditor.findPath(
      slate as ReactEditor,
      ReactEditor.toSlateNode(slate as ReactEditor, anchor)
    );
    const range = SlateEditor.range(slate, path);
    if (remove) {
      removeLink(slate, range);
      return;
    }
    SlateTransforms.select(slate, range);
    const rect = anchor.getBoundingClientRect();
    previousFocus.current = block.querySelector<HTMLElement>(
      '[contenteditable="true"]'
    );
    previousSelection.current = null;
    setError('');
    setLinkInput(linkInRange(slate, range)?.url ?? '');
    setLinkChoice(0);
    setMenu({
      x: rect.left,
      y: rect.bottom + 6,
      blockId,
      selectedText: SlateEditor.string(slate, range),
      range,
      link: true,
    });
  };
  /** A rendered link to a repository becomes a card in its paragraph. */
  const convertLink = async (anchor: HTMLAnchorElement) => {
    const url = githubCandidate('', anchor.getAttribute('href') ?? '');
    const block = anchor.closest<HTMLElement>('[data-yoopta-block-id]');
    const blockId = block?.dataset.yooptaBlockId;
    const slate = blockId ? editor.blockEditorsMap[blockId] : undefined;
    if (!url || !blockId || !slate) throw new Error('找不到這個連結');
    const range = SlateEditor.range(
      slate,
      ReactEditor.findPath(
        slate as ReactEditor,
        ReactEditor.toSlateNode(slate as ReactEditor, anchor)
      )
    );
    setError('');
    await toGitHubCard(blockId, range, url);
  };
  const convertLinkRef = useRef(convertLink);
  convertLinkRef.current = convertLink;
  const openForLinkRef = useRef(openForLink);
  openForLinkRef.current = openForLink;
  useEffect(() => {
    const edit = (event: Event) => {
      const detail = (event as CustomEvent<LinkRequest | undefined>).detail;
      if (detail?.anchor && detail.githubCard) {
        convertLinkRef
          .current(detail.anchor)
          .catch((reason) =>
            setError(reason instanceof Error ? reason.message : String(reason))
          );
        return;
      }
      if (detail?.anchor)
        try {
          openForLinkRef.current(detail.anchor, Boolean(detail.remove));
        } catch {
          setError('找不到這個連結，請重新選取文字。');
        }
      else openAtSelectionRef.current(true);
    };
    window.addEventListener(EDIT_LINK_EVENT, edit);
    return () => window.removeEventListener(EDIT_LINK_EVENT, edit);
  }, []);
  useEffect(() => {
    const openMenu = (event: Event) => {
      const detail = (event as CustomEvent<BlockMenuRequest>).detail;
      const block = document.querySelector(
        `[data-yoopta-block-id="${CSS.escape(detail.blockId)}"]`
      );
      if (block) openRef.current(block, detail.x, detail.y);
    };
    window.addEventListener(OPEN_BLOCK_MENU_EVENT, openMenu);
    return () => window.removeEventListener(OPEN_BLOCK_MENU_EVENT, openMenu);
  }, []);
  /** Applies a Slate edit to the remembered selection and keeps it selected. */
  const format = (change: (slate: BaseEditor, range: SlateRange) => void) => {
    if (!menu?.range) return;
    const slate = editor.blockEditorsMap[menu.blockId];
    if (!slate || SlateEditor.string(slate, menu.range) !== menu.selectedText)
      throw new Error('Selection changed');
    const ref = SlateEditor.rangeRef(slate, menu.range, { affinity: 'inward' });
    change(slate, menu.range);
    const after = ref.unref();
    if (!after) return;
    try {
      ReactEditor.focus(slate as ReactEditor);
    } catch {
      /* The block may have been re-rendered; the edit itself is applied. */
    }
    SlateTransforms.select(slate, after);
    // Firefox can drop the DOM selection while the edited leaves re-render.
    const reselect = () => {
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed) return;
      try {
        ReactEditor.focus(slate as ReactEditor);
        const dom = ReactEditor.toDOMRange(slate as ReactEditor, after);
        selection?.removeAllRanges();
        selection?.addRange(dom);
      } catch {
        /* Text changed again; keep the editor's own selection. */
      }
    };
    requestAnimationFrame(reselect);
    window.setTimeout(reselect, 80);
  };
  const applyLink = (url: string) =>
    run(
      () =>
        format((slate, range) =>
          setLink(slate, range, url, (href) =>
            editor.y.inline('link', {
              props: { url: href, nodeType: 'inline' },
              children: [],
            })
          )
        ),
      false
    );
  const run = (action: () => void | Promise<void>, restore = true) => {
    close(restore);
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
        touchContext.current =
          event.pointerType === 'touch' || event.pointerType === 'pen';
        cancelTouch();
        longPressed.current = false;
        if (
          event.pointerType !== 'touch' ||
          !event.isPrimary ||
          !(event.target instanceof Element)
        )
          return;
        const target = event.target;
        // A long press on text belongs to the system (select a word, the
        // loupe, Safari's edit menu); the block menu is on ⋮⋮ instead.
        if (leaveLongPressToSystem(target)) return;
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
        if (
          target &&
          leaveLongPressToSystem(target) &&
          (touchContext.current ||
            ['touch', 'pen'].includes(
              (event.nativeEvent as PointerEvent).pointerType
            ))
        ) {
          event.stopPropagation();
          return;
        }
        if (target && open(target, event.clientX, event.clientY)) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onKeyDown={(event) => {
        touchContext.current = false;
        if (
          (event.metaKey || event.ctrlKey) &&
          !event.altKey &&
          !event.shiftKey &&
          event.key.toLowerCase() === 'k' &&
          !window.getSelection()?.isCollapsed
        ) {
          if (openAtSelection(true)) {
            event.preventDefault();
            event.stopPropagation();
          }
          return;
        }
        if (
          (event.metaKey || event.ctrlKey) &&
          !event.altKey &&
          event.key === '/' &&
          event.target instanceof Element
        ) {
          const block = event.target.closest('[data-yoopta-block-id]');
          const rect = block?.getBoundingClientRect();
          if (
            rect &&
            open(event.target, rect.left + 24, rect.top + 24, false, true)
          ) {
            event.preventDefault();
            event.stopPropagation();
          }
          return;
        }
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
            style={position}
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
            {menu.link && menu.range ? (
              <LinkEditor
                input={linkInput}
                choice={linkChoice}
                pages={pages}
                hasLink={Boolean(
                  editor.blockEditorsMap[menu.blockId] &&
                    linkInRange(
                      editor.blockEditorsMap[menu.blockId],
                      menu.range
                    )
                )}
                onInput={(value) => {
                  setLinkInput(value);
                  setLinkChoice(0);
                }}
                onChoice={setLinkChoice}
                onApply={applyLink}
                onRemove={() =>
                  run(
                    () => format((slate, range) => removeLink(slate, range)),
                    false
                  )
                }
                onCancel={() => close()}
              />
            ) : (
              <>
                {menu.range && menu.selectedText && (
                  <>
                    <div className="cms-context-label">文字格式</div>
                    <div
                      className="cms-context-format"
                      role="group"
                      aria-label="文字格式"
                    >
                      {MARK_ITEMS.map(([mark, label, keys, Icon]) => {
                        const slate = editor.blockEditorsMap[menu.blockId];
                        const active = Boolean(
                          slate &&
                            menu.range &&
                            isMarkActive(slate, menu.range, mark)
                        );
                        return (
                          <button
                            key={mark}
                            type="button"
                            role="menuitemcheckbox"
                            aria-checked={active}
                            aria-label={label}
                            title={`${label}（${keys}）`}
                            onClick={() =>
                              run(
                                () =>
                                  format((slate, range) =>
                                    toggleMark(slate, range, mark)
                                  ),
                                false
                              )
                            }
                          >
                            <Icon size={16} aria-hidden="true" />
                          </button>
                        );
                      })}
                    </div>
                    {(
                      [
                        ['color', '文字顏色'],
                        ['bg', '背景顏色'],
                      ] as [ColorMarkName, string][]
                    ).map(([mark, label]) => {
                      const slate = editor.blockEditorsMap[menu.blockId];
                      const current =
                        slate && menu.range
                          ? rangeColor(slate, menu.range, mark)
                          : '';
                      return (
                        <div
                          key={mark}
                          className="cms-context-colors"
                          role="group"
                          aria-label={label}
                        >
                          {['', ...NOTE_COLORS].map((color) => {
                            const name = color
                              ? NOTE_COLOR_LABELS[color as NoteColor]
                              : '預設';
                            return (
                              <button
                                key={color || 'default'}
                                type="button"
                                role="menuitemradio"
                                aria-checked={current === color}
                                aria-label={`${label}：${name}`}
                                title={`${label}：${name}`}
                                className={
                                  mark === 'color'
                                    ? markClass(color)
                                    : markClass(undefined, color)
                                }
                                onClick={() =>
                                  run(
                                    () =>
                                      format((slate, range) =>
                                        setColor(slate, range, mark, color)
                                      ),
                                    false
                                  )
                                }
                              >
                                A
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => {
                        setLinkChoice(0);
                        setMenu({ ...menu, link: true });
                      }}
                    >
                      <Link2 size={16} />
                      {linkInput ? '編輯連結…' : '連結…'}
                      <kbd>{MOD}K</kbd>
                    </button>
                    {linkInput && (
                      <button
                        role="menuitem"
                        type="button"
                        onClick={() =>
                          run(
                            () =>
                              format((slate, range) =>
                                removeLink(slate, range)
                              ),
                            false
                          )
                        }
                      >
                        <Link2Off size={16} />
                        移除連結
                      </button>
                    )}
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() =>
                        run(
                          () =>
                            format((slate, range) => clearMarks(slate, range)),
                          false
                        )
                      }
                    >
                      <RemoveFormatting size={16} />
                      清除格式
                    </button>
                    <div className="cms-context-separator" aria-hidden="true" />
                  </>
                )}
                <div className="cms-context-label">區塊操作</div>
                {githubCandidate(menu.selectedText, linkInput) && (
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      const url = githubCandidate(menu.selectedText, linkInput);
                      if (!url) return;
                      close(false);
                      setError('');
                      toGitHubCard(menu.blockId, menu.range, url).catch(
                        (reason) =>
                          setError(
                            reason instanceof Error
                              ? reason.message
                              : String(reason)
                          )
                      );
                    }}
                  >
                    <FolderGit2 size={16} />
                    轉成 GitHub 卡片
                  </button>
                )}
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
                  onClick={() =>
                    run(() => copyText(getBlockSource(menu.blockId)))
                  }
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
                {CONVERTIBLE.has(
                  editor.getEditorValue()[menu.blockId]?.type ?? ''
                ) && (
                  <>
                    <button
                      role="menuitem"
                      type="button"
                      aria-expanded={Boolean(menu.turnInto)}
                      onClick={() =>
                        setMenu({ ...menu, turnInto: !menu.turnInto })
                      }
                    >
                      <Repeat2 size={16} />
                      轉換成
                      <kbd>{MOD}/</kbd>
                    </button>
                    {menu.turnInto && (
                      <div
                        className="cms-context-turn"
                        role="group"
                        aria-label="轉換成"
                      >
                        {TURN_INTO.map((item) => {
                          const current =
                            editor.getEditorValue()[menu.blockId]?.type ===
                            item.type;
                          return (
                            <button
                              key={item.type}
                              role="menuitemradio"
                              type="button"
                              aria-checked={current}
                              onClick={() =>
                                run(
                                  () => convert(menu.blockId, item.type),
                                  false
                                )
                              }
                            >
                              {item.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
                <button
                  role="menuitem"
                  type="button"
                  onClick={() =>
                    run(() => {
                      previousFocus.current?.focus({ preventScroll: true });
                      selectEditorBlock(editor, menu.blockId, false);
                    }, false)
                  }
                >
                  <MousePointer2 size={16} />
                  選取區塊
                </button>
                <button
                  role="menuitem"
                  type="button"
                  onClick={() =>
                    run(() => beginBlockPicking(menu.blockId), false)
                  }
                >
                  <MousePointer2 size={16} /> 多選區塊
                </button>
                <button
                  role="menuitem"
                  type="button"
                  onClick={() => run(() => pickAllBlocks(editor), false)}
                >
                  <MousePointer2 size={16} /> 全選
                </button>
                {(['上移', '下移'] as const).map((label, index) => {
                  const block = editor.getEditorValue()[menu.blockId];
                  const count = Object.keys(editor.getEditorValue()).length;
                  const to = (block?.meta.order ?? 0) + (index ? 1 : -1);
                  return (
                    <button
                      key={label}
                      role="menuitem"
                      type="button"
                      disabled={!block || to < 0 || to >= count}
                      onClick={() =>
                        run(() => editor.moveBlock(menu.blockId, to), false)
                      }
                    >
                      {index ? <ArrowDown size={16} /> : <ArrowUp size={16} />}
                      {label}
                      <kbd>
                        {MOD}
                        {SHIFT}
                        {index ? '↓' : '↑'}
                      </kbd>
                    </button>
                  );
                })}
                {onAnnotate && (
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => run(() => onAnnotate(menu))}
                  >
                    個人批注
                    <span>{menu.selectedText ? '選取文字' : '目前區塊'}</span>
                  </button>
                )}
                <button
                  role="menuitem"
                  type="button"
                  onClick={() => run(() => onAi(menu))}
                >
                  <Sparkles size={16} />問 AI
                  <span>{menu.selectedText ? '選取文字' : '目前區塊'}</span>
                </button>
                {onXCard && xPostUrl?.(menu) && (
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => run(() => onXCard(menu))}
                  >
                    <Sparkles size={16} />
                    轉為卡片並整理
                    <span>X 貼文</span>
                  </button>
                )}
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
                  ['ImageGallery', 'ImageCarousel'].includes(
                    editor.getEditorValue()[menu.blockId]?.type ?? ''
                  ) && (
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
                  {editor.getEditorValue()[menu.blockId]?.type ===
                  'ImageGallery'
                    ? '刪除整個圖片群組'
                    : editor.getEditorValue()[menu.blockId]?.type ===
                        'ImageCarousel'
                      ? '刪除整個輪播'
                      : '刪除區塊'}
                </button>
              </>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}

/** URL field plus page search; Enter applies a valid URL or the chosen page. */
function LinkEditor({
  input,
  choice,
  pages,
  hasLink,
  onInput,
  onChoice,
  onApply,
  onRemove,
  onCancel,
}: {
  input: string;
  choice: number;
  pages: LinkPage[];
  hasLink: boolean;
  onInput: (value: string) => void;
  onChoice: (index: number) => void;
  onApply: (url: string) => void;
  onRemove: () => void;
  onCancel: () => void;
}) {
  const url = normalizeLinkTarget(input);
  const query = normalized(input.trim());
  const matches = query
    ? pages.filter((page) => normalized(page.title).includes(query)).slice(0, 6)
    : pages.slice(0, 6);
  const options = [
    ...(url ? [{ key: 'url', label: url, url, detail: '套用網址' }] : []),
    ...matches.map((page) => ({
      key: page.id,
      label: page.title || '未命名筆記',
      url: `page:${page.id}`,
      detail: page.detail,
    })),
  ];
  const active = Math.min(choice, Math.max(options.length - 1, 0));
  return (
    <div className="cms-link-editor">
      <div className="cms-context-label">連結</div>
      <input
        // biome-ignore lint/a11y/noAutofocus: The editor opens on an explicit request.
        autoFocus
        aria-label="連結網址或頁面"
        placeholder="貼上網址，或輸入頁面名稱"
        value={input}
        onChange={(event) => onInput(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            event.stopPropagation();
            if (options.length)
              onChoice(
                (active +
                  (event.key === 'ArrowDown' ? 1 : -1) +
                  options.length) %
                  options.length
              );
          } else if (event.key === 'Enter') {
            event.preventDefault();
            const option = options[active];
            if (option) onApply(option.url);
          } else if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onCancel();
          }
        }}
      />
      {input.trim() && !url && !matches.length && (
        <p className="cms-link-hint">
          找不到頁面；網址需像 example.com 或 https://…
        </p>
      )}
      {options.map((option, index) => (
        <button
          key={option.key}
          type="button"
          role="menuitem"
          className={index === active ? 'active' : undefined}
          onMouseEnter={() => onChoice(index)}
          onClick={() => onApply(option.url)}
        >
          {option.key === 'url' ? (
            <Link2 size={16} aria-hidden="true" />
          ) : (
            <FileText size={16} aria-hidden="true" />
          )}
          <span className="cms-link-option">
            <span>{option.label}</span>
            {option.detail && <small>{option.detail}</small>}
          </span>
        </button>
      ))}
      {hasLink && (
        <button role="menuitem" type="button" onClick={onRemove}>
          <Link2Off size={16} aria-hidden="true" />
          移除連結
        </button>
      )}
    </div>
  );
}
