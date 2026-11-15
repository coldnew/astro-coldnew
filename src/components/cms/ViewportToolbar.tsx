import { useYooptaEditor } from '@yoopta/editor';
import {
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { menuStyle, visibleArea } from './menu-placement';
import { placeSelectionToolbar } from './selection-toolbar-placement';

/** Native Safari/keyboard selections do not always update Yoopta's block path. */
export function ViewportToolbarRoot({
  children,
}: {
  children: (value: { isOpen: boolean }) => ReactNode;
}) {
  const editor = useYooptaEditor();
  const [selection, setSelection] = useState({ isOpen: false });
  useLayoutEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const selection = getSelection();
        const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
        setSelection({
          isOpen: Boolean(
            !editor.readOnly &&
              range &&
              !selection?.isCollapsed &&
              selection?.toString().trim() &&
              editor.refElement?.contains(range.commonAncestorContainer)
          ),
        });
      });
    };
    document.addEventListener('selectionchange', update);
    update();
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('selectionchange', update);
    };
  }, [editor]);
  const selectedBlocks =
    !editor.readOnly &&
    Array.isArray(editor.path.selected) &&
    editor.path.selected.length > 0 &&
    ['mousemove', 'keyboard'].includes(editor.path.source ?? '');
  return children({ isOpen: selection.isOpen || selectedBlocks });
}

/** Keep Yoopta's actions, but place the toolbar in the visible viewport. */
export function ViewportToolbar({
  isOpen,
  hidden,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement> & { isOpen: boolean }) {
  const marker = useRef<HTMLDivElement>(null);
  const editor = useYooptaEditor();
  const [style, setStyle] = useState<CSSProperties>();
  const [touching, setTouching] = useState(false);
  useLayoutEffect(() => {
    let timer = 0;
    const start = (event: TouchEvent) => {
      if (
        event.target instanceof Node &&
        marker.current?.contains(event.target)
      )
        return;
      clearTimeout(timer);
      setTouching(true);
    };
    const end = (event: TouchEvent) => {
      if (event.touches.length) return;
      clearTimeout(timer);
      timer = window.setTimeout(() => setTouching(false), 250);
    };
    // Passive listeners never take over selection handles, pinch or scrolling.
    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchend', end, { passive: true });
    document.addEventListener('touchcancel', end, { passive: true });
    const reset = () => {
      clearTimeout(timer);
      setTouching(false);
    };
    window.addEventListener('blur', reset);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('touchstart', start);
      document.removeEventListener('touchend', end);
      document.removeEventListener('touchcancel', end);
      window.removeEventListener('blur', reset);
    };
  }, []);
  useLayoutEffect(() => {
    if (!isOpen || hidden) return;
    let frame = 0;
    const place = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const element = marker.current;
        const selection = window.getSelection();
        if (!element) return;
        const block =
          Array.isArray(editor.path.selected) && editor.path.selected.length
            ? editor.getBlock({ at: Math.max(...editor.path.selected) })
            : undefined;
        const blockElement = block
          ? editor.refElement?.querySelector(
              `[data-yoopta-block-id="${block.id}"]`
            )
          : null;
        const rect =
          selection?.rangeCount && !selection.isCollapsed
            ? selection.getRangeAt(0).getBoundingClientRect()
            : blockElement?.getBoundingClientRect();
        if (!rect) return;
        const view = visibleArea();
        const placement = placeSelectionToolbar(
          rect,
          { width: element.offsetWidth, height: element.scrollHeight + 2 },
          view,
          window.matchMedia('(pointer: coarse)').matches
        );
        if (!placement) {
          setStyle({ visibility: 'hidden', position: 'fixed' });
          return;
        }
        setStyle({
          ...menuStyle(placement),
          position: 'fixed',
          transform: 'none',
          maxWidth: Math.max(0, view.right - view.left - 16),
          overflow: 'auto',
          boxSizing: 'border-box',
        });
      });
    };
    place();
    document.addEventListener('selectionchange', place);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('selectionchange', place);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
    };
  }, [isOpen, hidden, editor, editor.path.selected]);
  if (!isOpen) return null;
  return createPortal(
    <div
      {...props}
      onPointerDownCapture={(event) => {
        props.onPointerDownCapture?.(event);
        // On iOS focus can move before the compatibility mousedown arrives.
        // Protect the range only for an intentional action; handles and page
        // gestures remain passive and retain all native defaults.
        if (
          !event.defaultPrevented &&
          event.isPrimary &&
          (event.pointerType === 'touch' || event.pointerType === 'pen') &&
          event.target instanceof Element &&
          event.target.closest('button:not(:disabled)')
        )
          event.preventDefault();
      }}
      hidden={hidden}
      ref={marker}
      role="toolbar"
      aria-label="文字格式"
      className={`yoopta-ui-floating-toolbar ${props.className ?? ''}`}
      style={{
        ...(style ?? { visibility: 'hidden', position: 'fixed' }),
        ...(touching ? { visibility: 'hidden' } : {}),
      }}
    >
      {children}
    </div>,
    document.body
  );
}
