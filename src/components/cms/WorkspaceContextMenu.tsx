import {
  Copy,
  CopyPlus,
  ExternalLink,
  FilePlus,
  FolderGit2,
  Home,
  Link2,
  Link2Off,
  PencilLine,
  Settings,
  TextSelect,
  Trash2,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { copyText } from './browser-utils';
import {
  EDIT_LINK_EVENT,
  type LinkRequest,
  leaveLongPressToSystem,
} from './EditorContextMenu';
import { githubCandidate } from './github-convert';
import { type SourceEditorHandle, sourceEditorFor } from './source-editor';

type TextControl = HTMLInputElement | HTMLTextAreaElement | SourceEditorHandle;
type Menu = {
  x: number;
  y: number;
  text: string;
  control?: TextControl;
  start?: number;
  end?: number;
  href?: string;
  /** A link inside the visual editor, which can be edited in place. */
  editorLink?: HTMLAnchorElement;
  pagePath?: string;
  value?: string;
  pageUrl: string;
  container: HTMLElement;
  anchor: Element;
  anchorLeft: number;
  anchorTop: number;
};
export function WorkspaceContextMenu({
  onNew,
  onHome,
  onSettings,
  onOpenPage,
  pageActions,
}: {
  onNew: () => void;
  onHome: () => void;
  onSettings: () => void;
  onOpenPage: (path: string) => void | Promise<void>;
  /** Actions for a page row in the sidebar, as in Notion's "⋯" menu. */
  pageActions?: {
    onNewChild: (path: string) => void | Promise<void>;
    onRename: (path: string) => void | Promise<void>;
    onDuplicate: (path: string) => void | Promise<void>;
    onTrash: (path: string) => void | Promise<void>;
  };
}) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const [error, setError] = useState('');
  const panel = useRef<HTMLDivElement>(null);
  const focus = useRef<HTMLElement | null>(null);
  const actions = useRef({
    onNew,
    onHome,
    onSettings,
    onOpenPage,
    pageActions,
  });
  actions.current = { onNew, onHome, onSettings, onOpenPage, pageActions };
  useEffect(() => {
    let touchContext = false;
    const pointer = (event: PointerEvent) => {
      touchContext = event.pointerType === 'touch';
    };
    const typing = () => {
      touchContext = false;
    };
    const handler = (event: MouseEvent) => {
      const target =
        event.target instanceof Element
          ? event.target
          : event.target instanceof Node
            ? event.target.parentElement
            : null;
      if (
        !target?.closest(
          '.cms-shell, .cms-context-menu, .cms-workspace-surface'
        )
      )
        return;
      if (
        target.closest('.cms-context-surface [data-yoopta-block-id]') &&
        leaveLongPressToSystem(target) &&
        (touchContext || (event as PointerEvent).pointerType === 'touch')
      ) {
        setMenu(null);
        return;
      }
      if (target.closest('.cms-context-menu')) {
        event.preventDefault();
        return;
      }
      // The editor's capture handler owns actual block actions. Everything
      // else gets the workspace/text/link menu, including blank space.
      if (
        target.closest('.cms-context-surface [data-yoopta-block-id]') &&
        !target.closest('input,textarea,select,a')
      ) {
        setMenu(null);
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      focus.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      const control = target.closest('input,textarea');
      const input =
        control instanceof HTMLInputElement ||
        control instanceof HTMLTextAreaElement
          ? control
          : sourceEditorFor(target);
      const start = input?.selectionStart ?? undefined,
        end = input?.selectionEnd ?? undefined;
      const text = input
        ? input.type !== 'password' && start !== undefined && end !== undefined
          ? input.value.slice(start, end)
          : ''
        : (window.getSelection()?.toString() ?? '');
      const href = target.closest('a')?.href;
      const anchor = target.closest('a');
      const editorLink = anchor?.closest(
        '.yoopta-editor [data-yoopta-block-id]'
      )
        ? anchor
        : undefined;
      const pagePath =
        target.closest<HTMLElement>('[data-page-path]')?.dataset.pagePath;
      const anchorRect = target.getBoundingClientRect();
      setError('');
      setMenu({
        x: event.clientX,
        y: event.clientY,
        text,
        control: input,
        start,
        end,
        href,
        editorLink,
        pagePath,
        value: input?.value,
        pageUrl: location.href,
        anchor: target,
        anchorLeft: anchorRect.left,
        anchorTop: anchorRect.top,
        container:
          target.closest<HTMLElement>('dialog[open], [popover]') ??
          document.body,
      });
    };
    const keyboard = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (
        !target?.closest(
          '.cms-shell, .cms-context-menu, .cms-workspace-surface'
        )
      )
        return;
      if (target?.closest('.cms-mdx-source')) return;
      // Yoopta listens for document-wide history/clipboard shortcuts. Text
      // controls own their native editing history and clipboard instead.
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        /^[zaycxv]$/i.test(event.key) &&
        target.closest('input,textarea,select')
      ) {
        event.stopPropagation();
        return;
      }
      if (
        event.key === 'ContextMenu' ||
        (event.shiftKey && event.key === 'F10')
      ) {
        if (
          target.closest('.cms-context-surface [data-yoopta-block-id]') &&
          !target.closest('input,textarea,select,a')
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        const rect = target.getBoundingClientRect();
        target.dispatchEvent(
          new MouseEvent('contextmenu', {
            bubbles: true,
            cancelable: true,
            clientX: rect.left + 8,
            clientY: rect.bottom,
          })
        );
      }
    };
    document.addEventListener('keydown', typing, true);
    document.addEventListener('keydown', keyboard, true);
    document.addEventListener('contextmenu', handler, true);
    document.addEventListener('pointerdown', pointer, true);
    return () => {
      document.removeEventListener('contextmenu', handler, true);
      document.removeEventListener('pointerdown', pointer, true);
      document.removeEventListener('keydown', typing, true);
      document.removeEventListener('keydown', keyboard, true);
    };
  }, []);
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
    const close = (event: Event) => {
      if (!panel.current?.contains(event.target as Node)) setMenu(null);
    };
    const resize = () => setMenu(null);
    const scroll = (event: Event) => {
      if (panel.current?.contains(event.target as Node)) return;
      // A trusted right-click may first scroll the sidebar into view. Its
      // queued scroll event arrives after contextmenu; only dismiss when
      // the anchor actually moves, rather than discarding the new menu.
      const rect = menu.anchor.getBoundingClientRect();
      if (
        !menu.anchor.isConnected ||
        Math.abs(rect.left - menu.anchorLeft) > 1 ||
        Math.abs(rect.top - menu.anchorTop) > 1
      )
        setMenu(null);
    };
    document.addEventListener('pointerdown', close, true);
    document.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('pointerdown', close, true);
      document.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', resize);
    };
  }, [menu]);
  const close = () => {
    setMenu(null);
    focus.current?.focus({ preventScroll: true });
  };
  const run = (action: () => void | Promise<void>) => {
    close();
    Promise.resolve()
      .then(action)
      // Say what went wrong (e.g. the page changed elsewhere).
      .catch((reason) =>
        setError(
          reason instanceof Error && reason.message
            ? reason.message.replace(/^\d{3}: /, '')
            : '操作未完成，請再試一次。'
        )
      );
  };
  const replaceControl = (text: string) => {
    const control = menu?.control;
    if (
      !control ||
      control.readOnly ||
      control.disabled ||
      menu.start === undefined ||
      menu.end === undefined
    )
      return;
    if (
      !control.isConnected ||
      control.value !== menu.value ||
      location.href !== menu.pageUrl
    )
      throw new Error('The field changed');
    const next =
      control.value.slice(0, menu.start) + text + control.value.slice(menu.end);
    control.focus();
    control.setSelectionRange(menu.start, menu.end);
    if (control.type === 'mdx') {
      (control as SourceEditorHandle).replace(menu.start, menu.end, text);
      return;
    }
    document.execCommand(text ? 'insertText' : 'delete', false, text);
    if (control.value === next) return;
    const prototype =
      control instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(
      control,
      next
    );
    (control as HTMLInputElement | HTMLTextAreaElement).dispatchEvent(
      new Event('input', { bubbles: true })
    );
    control.focus();
    control.setSelectionRange(
      menu.start + text.length,
      menu.start + text.length
    );
  };
  return (
    <>
      {error && (
        <p className="cms-context-error" role="alert">
          {error}
        </p>
      )}
      {menu &&
        createPortal(
          <div
            ref={panel}
            className="cms-context-menu"
            role="menu"
            aria-label={
              menu.control ? '文字操作' : menu.href ? '連結操作' : '工作區操作'
            }
            style={position}
            onKeyDown={(event) => {
              const buttons = Array.from(
                panel.current?.querySelectorAll<HTMLButtonElement>(
                  'button:not(:disabled)'
                ) ?? []
              );
              const current = buttons.indexOf(
                document.activeElement as HTMLButtonElement
              );
              if (event.key === 'Escape' || event.key === 'Tab') {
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
            <div className="cms-context-label">
              {menu.control
                ? '文字操作'
                : menu.href
                  ? '連結操作'
                  : menu.pagePath
                    ? '頁面操作'
                    : '工作區操作'}
            </div>
            {menu.text && (
              <button
                role="menuitem"
                type="button"
                onClick={() => run(() => copyText(menu.text))}
              >
                <Copy size={16} />
                複製選取文字
              </button>
            )}
            {menu.control && (
              <>
                {!menu.text && menu.control.type !== 'password' && (
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => run(() => copyText(menu.value ?? ''))}
                  >
                    <Copy size={16} />
                    複製欄位內容
                  </button>
                )}

                <button
                  role="menuitem"
                  type="button"
                  disabled={menu.start === undefined || menu.control.disabled}
                  onClick={() =>
                    run(() => {
                      menu.control?.focus();
                      menu.control?.select();
                    })
                  }
                >
                  <TextSelect size={16} />
                  全選
                </button>
                <button
                  role="menuitem"
                  type="button"
                  disabled={
                    !menu.text ||
                    menu.control.readOnly ||
                    menu.control.disabled ||
                    menu.start === undefined
                  }
                  onClick={() => run(() => replaceControl(''))}
                >
                  <Trash2 size={16} />
                  刪除選取文字
                </button>
                {navigator.clipboard?.readText && (
                  <button
                    role="menuitem"
                    type="button"
                    disabled={
                      menu.control.readOnly ||
                      menu.control.disabled ||
                      menu.start === undefined
                    }
                    onClick={() =>
                      run(async () =>
                        replaceControl(await navigator.clipboard.readText())
                      )
                    }
                  >
                    貼上
                  </button>
                )}
                <div className="cms-context-label">
                  也可使用 Ctrl／⌘ C、V、Z
                </div>
              </>
            )}
            {menu.href && (
              <>
                <button
                  role="menuitem"
                  type="button"
                  onClick={() => run(() => copyText(menu.href ?? ''))}
                >
                  <Copy size={16} />
                  複製連結網址
                </button>
                {menu.editorLink && (
                  <>
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => {
                        const anchor = menu.editorLink;
                        close();
                        window.dispatchEvent(
                          new CustomEvent<LinkRequest>(EDIT_LINK_EVENT, {
                            detail: { anchor: anchor as HTMLAnchorElement },
                          })
                        );
                      }}
                    >
                      <Link2 size={16} />
                      編輯連結…
                    </button>
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => {
                        const anchor = menu.editorLink;
                        close();
                        window.dispatchEvent(
                          new CustomEvent<LinkRequest>(EDIT_LINK_EVENT, {
                            detail: {
                              anchor: anchor as HTMLAnchorElement,
                              remove: true,
                            },
                          })
                        );
                      }}
                    >
                      <Link2Off size={16} />
                      移除連結
                    </button>
                    {githubCandidate('', menu.href ?? '') && (
                      <button
                        role="menuitem"
                        type="button"
                        onClick={() => {
                          const anchor = menu.editorLink;
                          close();
                          window.dispatchEvent(
                            new CustomEvent<LinkRequest>(EDIT_LINK_EVENT, {
                              detail: {
                                anchor: anchor as HTMLAnchorElement,
                                githubCard: true,
                              },
                            })
                          );
                        }}
                      >
                        <FolderGit2 size={16} />
                        轉成 GitHub 卡片
                      </button>
                    )}
                  </>
                )}
                {/^(https?:)/.test(menu.href) && (
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      window.open(menu.href, '_blank', 'noopener,noreferrer');
                      close();
                    }}
                  >
                    <ExternalLink size={16} />
                    在新分頁開啟
                  </button>
                )}
              </>
            )}
            {menu.pagePath && (
              <button
                role="menuitem"
                type="button"
                onClick={() =>
                  run(() => actions.current.onOpenPage(menu.pagePath ?? ''))
                }
              >
                <ExternalLink size={16} />
                開啟這個頁面
              </button>
            )}
            {menu.pagePath && actions.current.pageActions && (
              <>
                <button
                  role="menuitem"
                  type="button"
                  onClick={() =>
                    run(() =>
                      actions.current.pageActions?.onNewChild(
                        menu.pagePath ?? ''
                      )
                    )
                  }
                >
                  <FilePlus size={16} />
                  新增子頁面
                </button>
                <button
                  role="menuitem"
                  type="button"
                  onClick={() =>
                    run(() =>
                      actions.current.pageActions?.onRename(menu.pagePath ?? '')
                    )
                  }
                >
                  <PencilLine size={16} />
                  重新命名
                </button>
                <button
                  role="menuitem"
                  type="button"
                  onClick={() =>
                    run(() =>
                      actions.current.pageActions?.onDuplicate(
                        menu.pagePath ?? ''
                      )
                    )
                  }
                >
                  <CopyPlus size={16} />
                  建立副本
                </button>
                <button
                  role="menuitem"
                  type="button"
                  className="cms-context-danger"
                  onClick={() =>
                    run(() =>
                      actions.current.pageActions?.onTrash(menu.pagePath ?? '')
                    )
                  }
                >
                  <Trash2 size={16} />
                  移到垃圾桶
                </button>
                <div className="cms-context-separator" aria-hidden="true" />
              </>
            )}
            {!menu.control && (
              <>
                <button
                  role="menuitem"
                  type="button"
                  onClick={() =>
                    run(() =>
                      copyText(
                        menu.pagePath
                          ? `${location.origin}/app?path=${encodeURIComponent(menu.pagePath)}`
                          : location.href
                      )
                    )
                  }
                >
                  <Copy size={16} />
                  複製頁面連結
                </button>
                {menu.container.tagName !== 'DIALOG' && (
                  <>
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => run(() => actions.current.onNew())}
                    >
                      <FilePlus size={16} />
                      新增筆記
                    </button>
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => run(() => actions.current.onHome())}
                    >
                      <Home size={16} />
                      工作區首頁
                    </button>
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => run(() => actions.current.onSettings())}
                    >
                      <Settings size={16} />
                      伺服器設定
                    </button>
                  </>
                )}
              </>
            )}
          </div>,
          menu.container
        )}
    </>
  );
}
