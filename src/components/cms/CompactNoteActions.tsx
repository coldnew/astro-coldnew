import {
  Code2,
  ExternalLink,
  FileText,
  Globe,
  History,
  ListTree,
  MessageSquare,
  MoreHorizontal,
  Settings,
  Star,
} from 'lucide-react';
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { placeMenu, visibleArea } from './menu-placement';

/** Phones, and touch tablets in portrait, fold the note tools into one menu. */
export const COMPACT_TOP_BAR =
  '(max-width: 640px), (pointer: coarse) and (max-width: 1023px)';

/**
 * Secondary note tools (preview, history, favourite…) in one ⋯ menu: a
 * dropdown on a desktop, a bottom sheet on a phone or touch tablet.
 */
export function CompactNoteActions({ children }: { children: ReactNode }) {
  const [compact, setCompact] = useState(false);
  const details = useRef<HTMLDetailsElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>();
  useEffect(() => {
    const media = matchMedia(COMPACT_TOP_BAR);
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !details.current?.contains(event.target)
      )
        details.current?.removeAttribute('open');
    };
    const place = () => {
      const root = details.current;
      const menu = panel.current;
      if (!root?.open || !menu) return;
      const anchor = root.querySelector('summary')?.getBoundingClientRect();
      if (!anchor) return;
      const view = visibleArea();
      const height = Math.max(0, view.bottom - view.top - 16);
      const panelHeight = Math.min(menu.scrollHeight + 2, height);
      const placement = placeMenu(
        anchor,
        { width: menu.offsetWidth, height: panelHeight },
        view
      );
      setStyle({
        left: placement.x,
        top: compact ? view.bottom - panelHeight - 8 : placement.y,
        maxHeight: height,
        maxWidth: Math.max(0, view.right - view.left - 16),
      });
    };
    const root = details.current;
    root?.addEventListener('toggle', place);
    document.addEventListener('pointerdown', close);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    return () => {
      root?.removeEventListener('toggle', place);
      document.removeEventListener('pointerdown', close);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
    };
  }, [compact]);
  return (
    <details
      className="cms-compact-note-actions"
      ref={details}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !details.current?.open) return;
        event.preventDefault();
        event.stopPropagation();
        details.current.removeAttribute('open');
        details.current.querySelector('summary')?.focus();
      }}
    >
      <summary aria-label="筆記工具" title="筆記工具">
        <MoreHorizontal size={20} aria-hidden="true" />
        <span>工具</span>
      </summary>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: delegated click includes keyboard activation of semantic controls. */}
      <div
        ref={panel}
        className="cms-toolbar-actions cms-compact-note-panel"
        style={style}
        onClick={(event) => {
          if (
            event.target instanceof Element &&
            event.target.closest('button:not(:disabled),a')
          )
            details.current?.removeAttribute('open');
        }}
      >
        {children}
      </div>
    </details>
  );
}

/**
 * The note's ⋯ menu: publishing and page settings, history and favorite,
 * reading tools, then the source/visual switch. Phone-only items carry
 * `cms-phone-menu-only`; the rest also show as desktop top-bar icons.
 */
export function NoteMenuItems({
  publishing,
  hasPage,
  favorite,
  favoriteDisabled,
  previewUrl,
  visual,
  onPublish,
  onHistory,
  onFavorite,
  onAnnotations,
  onToggleMode,
}: {
  publishing: boolean;
  hasPage: boolean;
  favorite: boolean;
  favoriteDisabled: boolean;
  previewUrl: string;
  visual: boolean;
  onPublish: () => void;
  onHistory: () => void;
  onFavorite: () => void;
  onAnnotations: () => void;
  onToggleMode: () => void;
}) {
  return (
    <>
      {/* Phones: one menu in groups — publishing and page, reading tools, then source. */}
      {publishing && hasPage && (
        <button
          type="button"
          className="cms-phone-menu-only"
          popoverTarget="note-page-settings"
          popoverTargetAction="show"
          onClick={onPublish}
        >
          <Globe size={16} aria-hidden="true" />
          <span className="cms-secondary-action-label">發布</span>
        </button>
      )}
      <button
        type="button"
        className="cms-phone-menu-only"
        popoverTarget="note-page-settings"
        popoverTargetAction="show"
      >
        <Settings size={16} aria-hidden="true" />
        <span className="cms-secondary-action-label">頁面設定</span>
      </button>
      {hasPage && (
        <button
          type="button"
          aria-label="版本紀錄"
          title="版本紀錄"
          onClick={onHistory}
        >
          <History size={16} aria-hidden="true" />
          <span className="cms-secondary-action-label">版本紀錄</span>
        </button>
      )}
      {hasPage && (
        <button
          type="button"
          disabled={favoriteDisabled}
          aria-label={favorite ? '取消收藏' : '收藏'}
          title={favorite ? '取消收藏' : '收藏'}
          onClick={onFavorite}
        >
          <Star
            size={17}
            aria-hidden="true"
            fill={favorite ? 'currentColor' : 'none'}
          />
          <span className="cms-secondary-action-label">
            {favorite ? '取消收藏' : '收藏'}
          </span>
        </button>
      )}
      <button
        type="button"
        className="cms-phone-menu-only cms-menu-break cms-outline-menu"
        onClick={() =>
          document
            .querySelector<HTMLButtonElement>('.cms-outline-toggle')
            ?.click()
        }
      >
        <ListTree size={16} aria-hidden="true" />
        <span className="cms-secondary-action-label">目錄</span>
      </button>
      <button
        type="button"
        className="cms-phone-menu-only"
        onClick={onAnnotations}
      >
        <MessageSquare size={16} aria-hidden="true" />
        <span className="cms-secondary-action-label">批注</span>
      </button>
      {previewUrl && (
        <a
          href={previewUrl}
          target="_blank"
          rel="noreferrer"
          aria-label="筆記預覽"
          title="筆記預覽"
        >
          <ExternalLink size={16} aria-hidden="true" />
          <span className="cms-secondary-action-label">筆記預覽</span>
        </a>
      )}
      <button
        type="button"
        className="cms-phone-menu-only cms-menu-break"
        onClick={onToggleMode}
      >
        {visual ? (
          <Code2 size={16} aria-hidden="true" />
        ) : (
          <FileText size={16} aria-hidden="true" />
        )}
        <span className="cms-secondary-action-label">
          {visual ? 'MDX 原始碼' : '視覺編輯'}
        </span>
      </button>
    </>
  );
}
