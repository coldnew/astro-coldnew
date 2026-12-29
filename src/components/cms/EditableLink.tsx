import { type PluginElementRenderProps, useYooptaEditor } from '@yoopta/editor';
import {
  Check,
  Copy,
  ExternalLink,
  PanelRight,
  Pencil,
  Unlink,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Editor, Transforms } from 'slate';
import { ReactEditor } from 'slate-react';
import { cleanUrl } from '../../lib/clean-url';
import { copyText } from './browser-utils';
import { menuStyle, placeMenu } from './menu-placement';
import { normalizeLinkTarget, removeLink } from './text-format';

/**
 * `detail: { id, fragment, peek }`: open a `page:` link (or a `#heading` on
 * this page, with an empty id) in the main view or the side peek.
 */
export const PAGE_LINK_EVENT = 'cms:page-link';

const HOVER_OPEN_MS = 350;
const HOVER_CLOSE_MS = 250;
const CARD_SIZE = { width: 320, height: 310 };
type LinkPreview = {
  title: string;
  description: string;
  site: string;
  image?: string;
};
// Share requests across links; failed previews keep the ordinary link actions.
const previews = new Map<string, Promise<LinkPreview | null>>();
function loadPreview(url: string) {
  let request = previews.get(url);
  if (!request) {
    request = fetch('/api/workspace/bookmark', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
      signal: AbortSignal.timeout(15000),
    })
      .then(async (response) => {
        if (!response.ok) return null;
        return (await response.json()).bookmark as LinkPreview;
      })
      .catch(() => null);
    const oldest = previews.keys().next().value;
    if (previews.size >= 100 && oldest) previews.delete(oldest);
    previews.set(url, request);
  }
  return request;
}

function openPageLink(url: string, peek: boolean) {
  const [id, fragment = ''] = url.replace(/^page:/, '').split(/#(.*)/s);
  window.dispatchEvent(
    new CustomEvent(PAGE_LINK_EVENT, {
      detail: { id, fragment, peek: peek && Boolean(id) },
    })
  );
}

/** What the card shows for the address: a readable host and path. */
function shownAddress(url: string) {
  if (url.startsWith('page:')) return '筆記頁面';
  if (url.startsWith('#'))
    return `本頁標題 ${decodeURIComponent(url.slice(1))}`;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'mailto:' || parsed.protocol === 'tel:')
      return decodeURIComponent(parsed.pathname);
    return decodeURI(
      `${parsed.host}${parsed.pathname === '/' ? '' : parsed.pathname}${parsed.search}${parsed.hash}`
    );
  } catch {
    return url;
  }
}

/**
 * Keep linked text selectable in Slate; a plain click edits the note.
 * Hovering (or tapping, on touch screens) shows a small card, as in
 * Notion: open in a new tab, copy, edit the address, or remove the link.
 */
/** An address as people read it: percent-escapes decoded; '' stays undefined. */
export function readableUrl(url: string): string | undefined {
  if (!url) return undefined;
  try {
    return decodeURI(url);
  } catch {
    return url;
  }
}

/** The visible text of a link element. */
export function linkText(element: { children?: unknown }): string {
  const walk = (node: unknown): string =>
    !node || typeof node !== 'object'
      ? ''
      : typeof (node as { text?: unknown }).text === 'string'
        ? (node as { text: string }).text
        : ((node as { children?: unknown[] }).children ?? [])
            .map(walk)
            .join('');
  return walk(element).trim();
}

export function EditableLink({
  attributes,
  children,
  element,
}: PluginElementRenderProps) {
  const editor = useYooptaEditor();
  const url = typeof element.props?.url === 'string' ? element.props.url : '';
  let safe = false;
  try {
    safe =
      Boolean(url.trim()) &&
      ['http:', 'https:', 'mailto:', 'tel:', 'page:'].includes(
        new URL(url, 'https://notes.invalid/').protocol
      );
  } catch {
    /* Invalid URLs remain editable text. */
  }
  const anchor = useRef<HTMLAnchorElement | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const [card, setCard] = useState<ReturnType<typeof placeMenu> | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<{
    url: string;
    data: LinkPreview | null;
  } | null>(null);
  const visible = Boolean(card);
  useEffect(() => {
    if (!visible || !/^https?:\/\//i.test(url)) return;
    let active = true;
    void loadPreview(url).then((data) => {
      if (active) setPreview({ url, data });
    });
    return () => {
      active = false;
    };
  }, [visible, url]);
  const metadata = preview && preview.url === url ? preview.data : null;
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const place = () => {
    const box = anchor.current?.getBoundingClientRect();
    if (box) setCard(placeMenu(box, CARD_SIZE));
  };
  const show = (delay: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(place, delay);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setCard(null);
      setEditing(null);
      setCopied(false);
      setError('');
    }, HOVER_CLOSE_MS);
  };
  const close = () => {
    window.clearTimeout(timer.current);
    setCard(null);
    setEditing(null);
    setError('');
  };
  // The card follows the link when the page scrolls, and Escape closes it.
  useEffect(() => {
    if (!card) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', place, true);
    };
  });

  /** The Slate editor and path of this link, for edits from the card. */
  const target = () => {
    const blockId = anchor.current
      ?.closest('[data-yoopta-block-id]')
      ?.getAttribute('data-yoopta-block-id');
    const slate = blockId ? editor.blockEditorsMap[blockId] : undefined;
    if (!slate) return null;
    try {
      return {
        slate,
        path: ReactEditor.findPath(slate as ReactEditor, element),
      };
    } catch {
      return null;
    }
  };
  const save = () => {
    const next = normalizeLinkTarget(editing ?? '');
    if (!next) {
      setError('請輸入有效的網址');
      return;
    }
    const found = target();
    if (!found) return;
    Transforms.setNodes(
      found.slate,
      { props: { ...element.props, url: cleanUrl(next) } } as never,
      { at: found.path }
    );
    close();
  };
  const unlink = () => {
    const found = target();
    if (!found) return;
    removeLink(found.slate, Editor.range(found.slate, found.path));
    close();
  };

  const page = url.startsWith('page:') || url.startsWith('#');
  const keep = (event: { preventDefault: () => void }) =>
    // Buttons in the card never take the caret out of the note.
    event.preventDefault();
  const popup =
    card && safe
      ? createPortal(
          <div
            className="cms-link-card"
            role="dialog"
            aria-label="連結"
            style={menuStyle(card)}
            onMouseEnter={() => window.clearTimeout(timer.current)}
            onMouseLeave={() => (editing === null ? hide() : undefined)}
          >
            {editing === null ? (
              <>
                {metadata && (
                  <div className="cms-link-card-preview">
                    {metadata.image && (
                      <img
                        src={metadata.image}
                        alt=""
                        onError={(event) => {
                          event.currentTarget.hidden = true;
                        }}
                      />
                    )}
                    <strong>{metadata.title || metadata.site}</strong>
                    {metadata.description && <p>{metadata.description}</p>}
                    <small>{metadata.site}</small>
                  </div>
                )}
                <span className="cms-link-card-address" title={url}>
                  {shownAddress(url)}
                </span>
                <div className="cms-link-card-actions">
                  {page ? (
                    <>
                      <button
                        type="button"
                        onMouseDown={keep}
                        onClick={() => {
                          close();
                          openPageLink(url, false);
                        }}
                      >
                        <ExternalLink size={14} aria-hidden="true" /> 開啟頁面
                      </button>
                      {url.startsWith('page:') && (
                        <button
                          type="button"
                          onMouseDown={keep}
                          onClick={() => {
                            close();
                            openPageLink(url, true);
                          }}
                        >
                          <PanelRight size={14} aria-hidden="true" /> 側邊預覽
                        </button>
                      )}
                    </>
                  ) : (
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={close}
                    >
                      <ExternalLink size={14} aria-hidden="true" /> 開啟
                    </a>
                  )}
                  {!page && (
                    <button
                      type="button"
                      aria-label="複製連結"
                      title="複製連結"
                      onMouseDown={keep}
                      onClick={() =>
                        void copyText(url).then(() => setCopied(true))
                      }
                    >
                      {copied ? (
                        <Check size={14} aria-hidden="true" />
                      ) : (
                        <Copy size={14} aria-hidden="true" />
                      )}
                    </button>
                  )}
                  {!editor.readOnly && (
                    <>
                      <button
                        type="button"
                        aria-label="編輯連結"
                        title="編輯連結"
                        onMouseDown={keep}
                        onClick={() => setEditing(url)}
                      >
                        <Pencil size={14} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label="移除連結"
                        title="移除連結"
                        onMouseDown={keep}
                        onClick={unlink}
                      >
                        <Unlink size={14} aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              </>
            ) : (
              <form
                className="cms-link-card-edit"
                onSubmit={(event) => {
                  event.preventDefault();
                  save();
                }}
              >
                <input
                  // biome-ignore lint/a11y/noAutofocus: the field is what was asked for
                  autoFocus
                  type="text"
                  inputMode="url"
                  aria-label="連結網址"
                  value={editing}
                  onChange={(event) => {
                    setEditing(event.target.value);
                    setError('');
                  }}
                  onKeyDown={(event) => {
                    event.stopPropagation();
                    if (event.key === 'Escape') close();
                  }}
                />
                <button type="submit">儲存</button>
                {error && <small role="alert">{error}</small>}
              </form>
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <a
        {...attributes}
        ref={(node) => {
          anchor.current = node;
          const ref = (attributes as { ref?: unknown }).ref;
          if (typeof ref === 'function') ref(node);
          else if (ref && typeof ref === 'object')
            (ref as { current: unknown }).current = node;
        }}
        data-element-type="link"
        // `[](url)` has no text and would be invisible: show the address.
        data-empty-url={linkText(element) ? undefined : readableUrl(url)}
        href={safe ? url : undefined}
        target="_blank"
        rel="noopener noreferrer"
        title={
          url.startsWith('page:')
            ? '⌘／Ctrl 點擊開啟頁面，⌥／Alt 點擊在側邊預覽'
            : url.startsWith('#')
              ? '⌘／Ctrl 點擊捲動到這個標題'
              : undefined
        }
        onMouseEnter={() => show(HOVER_OPEN_MS)}
        onMouseLeave={() => (editing === null ? hide() : undefined)}
        onClick={(event) => {
          // page: links open inside the app; ⌥-click peeks at the side.
          if (
            (url.startsWith('page:') || url.startsWith('#')) &&
            (event.metaKey || event.ctrlKey || event.altKey)
          ) {
            event.preventDefault();
            openPageLink(url, event.altKey);
            return;
          }
          if (!event.metaKey && !event.ctrlKey) {
            event.preventDefault();
            // A tap on a touch screen has no hover: show the card now.
            show(0);
          }
        }}
      >
        {children}
      </a>
      {popup}
    </>
  );
}
