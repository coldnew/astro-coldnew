import { MoreHorizontal } from 'lucide-react';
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

/** Keep secondary actions discoverable without crowding a narrow top bar. */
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
    if (!compact) return;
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
        top: view.bottom - panelHeight - 8,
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
  if (!compact) return <div className="cms-toolbar-actions">{children}</div>;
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
