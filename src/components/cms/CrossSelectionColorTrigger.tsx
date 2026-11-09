import type { YooEditor } from '@yoopta/editor';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { captureColorSelection } from './selection-colors';

/** Upstream hides equal-offset cross-node ranges, so cross-block entry tracks DOM selection. */
export function CrossSelectionColorTrigger({
  editor,
  enabled,
  version,
  onOpen,
}: {
  editor: YooEditor;
  enabled: boolean;
  version: number;
  onOpen: (anchor: HTMLElement) => void;
}) {
  const [entry, setEntry] = useState<{
    left: number;
    top: number;
    reason?: string;
  }>();
  const open = useRef(onOpen);
  open.current = onOpen;
  useEffect(() => {
    void version;
    if (!enabled) {
      setEntry(undefined);
      return;
    }
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const selection = window.getSelection();
        if (!selection?.rangeCount || selection.isCollapsed) {
          setEntry(undefined);
          return;
        }
        const range = selection.getRangeAt(0);
        const block = (node: Node) =>
          (node instanceof Element ? node : node.parentElement)?.closest(
            '[data-yoopta-block-id]'
          );
        if (
          !block(range.startContainer) ||
          block(range.startContainer) === block(range.endContainer) ||
          !editor.refElement?.contains(range.commonAncestorContainer)
        ) {
          setEntry(undefined);
          return;
        }
        const captured = captureColorSelection(editor, selection);
        const rect = range.getBoundingClientRect();
        setEntry({
          left: Math.max(16, Math.min(rect.left, innerWidth - 260)),
          top: Math.max(8, Math.min(rect.bottom + 8, innerHeight - 60)),
          reason: captured.ok ? undefined : captured.reason,
        });
      });
    };
    document.addEventListener('selectionchange', update);
    document.addEventListener('mouseup', update);
    document.addEventListener('keyup', update);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    update();
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('selectionchange', update);
      document.removeEventListener('mouseup', update);
      document.removeEventListener('keyup', update);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [editor, enabled, version]);
  if (!enabled || !entry) return null;
  return createPortal(
    <button
      type="button"
      className="cms-cross-selection-colors"
      style={{ left: entry.left, top: entry.top }}
      disabled={Boolean(entry.reason)}
      title={entry.reason ?? '文字顏色與背景'}
      aria-label={entry.reason ?? '文字顏色與背景'}
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => open.current(event.currentTarget)}
    >
      <span className="cms-color-trigger" aria-hidden="true">
        A
      </span>
      {entry.reason ? '選取包含無法調色的區塊' : '文字顏色與背景'}
    </button>,
    document.body
  );
}
