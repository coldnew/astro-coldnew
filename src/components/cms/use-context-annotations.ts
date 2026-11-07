import type { YooEditor } from '@yoopta/editor';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  projectAnnotationText,
  resolveAnnotationTarget,
} from '../../lib/annotation-projection.mjs';
import { readAnnotations } from '../../lib/annotations.mjs';
import type { AnnotationRequest } from './AnnotationPanel';
import {
  type AnnotationScope,
  type AnnotationSelection,
  annotationDomRanges,
  captureAnnotationSelection,
} from './annotation-editor';
import type { MdxSession } from './mdx-adapter';
import { sourceEditorFor } from './source-editor';

type Options = {
  editor: YooEditor;
  session: React.RefObject<MdxSession | null>;
  markdown: string;
  values?: unknown[];
  mode: string;
  pageId: string;
  workspaceId: string;
  disabled: boolean;
  fallback: (value: ReturnType<YooEditor['getEditorValue']>) => string;
  onActivate: () => void;
};
export function useContextAnnotations(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState<AnnotationSelection>();
  const [request, setRequest] = useState<AnnotationRequest>();
  const [activeId, setActiveId] = useState<string>();
  const [reanchor, setReanchor] = useState<string>();
  const [message, setMessage] = useState('');
  const [markers, setMarkers] = useState<Map<string, string[]>>(new Map());
  const ranges = useRef<ReturnType<typeof annotationDomRanges>>([]);
  const requestId = useRef(0);
  const projection = useMemo(
    () =>
      projectAnnotationText(options.markdown, options.session.current?.format),
    [options.markdown, options.session]
  );
  const notes = useMemo(
    () => readAnnotations(options.values),
    [options.values]
  );
  const activate = () => {
    latest.current.onActivate();
    setOpen(true);
  };
  const start = (scope?: AnnotationScope) => {
    try {
      const current = latest.current;
      if (current.disabled)
        throw new Error('目前不能修改批注，請先解除鎖定或處理衝突');
      const captured = scope
        ? captureAnnotationSelection(
            current.editor,
            current.session.current,
            current.mode,
            current.fallback,
            scope
          )
        : (captureAnnotationSelection(
            current.editor,
            current.session.current,
            current.mode,
            current.fallback
          ) ??
          (document.activeElement?.closest('.cms-annotation-adder')
            ? selection
            : undefined));
      if (!captured)
        throw new Error(
          '請先在同一段落或標題內選取文字；整篇想法可新增整頁備忘'
        );
      activate();
      setRequest({
        key: ++requestId.current,
        pageId: current.pageId,
        target: captured.target,
        reanchorId: reanchor,
      });
      setSelection(undefined);
      setMessage('');
      setReanchor(undefined);
    } catch (cause) {
      activate();
      setMessage(cause instanceof Error ? cause.message : '無法辨識選取內容');
    }
  };
  const actions = useRef({ start });
  actions.current = { start };
  // biome-ignore lint/correctness/useExhaustiveDependencies: page identity changes reset transient editor state.
  useEffect(() => {
    setOpen(false);
    setRequest(undefined);
    setSelection(undefined);
    setActiveId(undefined);
    setReanchor(undefined);
    setMessage('');
  }, [options.pageId, options.workspaceId]);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        try {
          const current = latest.current;
          if (current.disabled) {
            setSelection(undefined);
            return;
          }
          const value = captureAnnotationSelection(
            current.editor,
            current.session.current,
            current.mode,
            current.fallback
          );
          setSelection((previous) =>
            JSON.stringify(previous) === JSON.stringify(value)
              ? previous
              : value
          );
        } catch {
          setSelection(undefined);
        }
      });
    };
    const key = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === 'm' &&
        (document.activeElement?.closest(
          '.cms-editor.visible,.cms-mdx-source'
        ) ||
          window
            .getSelection()
            ?.anchorNode?.parentElement?.closest('.cms-editor.visible'))
      ) {
        event.preventDefault();
        event.stopPropagation();
        actions.current.start();
      }
    };
    document.addEventListener('selectionchange', update);
    document.addEventListener('mdx-selectionchange', update);
    document.addEventListener('keyup', update);
    window.addEventListener('keydown', key, true);
    const hide = () => setSelection(undefined);
    window.addEventListener('resize', hide);
    window.addEventListener('scroll', update, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('selectionchange', update);
      document.removeEventListener('mdx-selectionchange', update);
      document.removeEventListener('keyup', update);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', hide);
      window.removeEventListener('scroll', update);
    };
  }, []);
  useEffect(() => {
    const registry = (CSS as unknown as { highlights?: Map<string, unknown> })
      .highlights;
    const HighlightClass = (
      window as unknown as { Highlight?: new (...ranges: Range[]) => unknown }
    ).Highlight;
    const update = () => {
      let next: ReturnType<typeof annotationDomRanges> = [];
      if (options.mode === 'visual' && options.session.current) {
        try {
          next = annotationDomRanges(
            options.editor,
            options.session.current,
            projection,
            notes
              .filter(
                (note) =>
                  note.supported &&
                  note.id &&
                  (!note.resolved || note.id === activeId)
              )
              .map((note) => ({ id: note.id as string, target: note.target })),
            options.fallback
          );
        } catch {}
      }
      ranges.current = next;
      const counts = new Map<string, string[]>();
      for (const value of next)
        counts.set(value.blockId, [
          ...(counts.get(value.blockId) ?? []),
          value.id,
        ]);
      setMarkers((previous) =>
        JSON.stringify([...previous]) === JSON.stringify([...counts])
          ? previous
          : counts
      );
      if (registry && HighlightClass) {
        registry.set(
          'personal-annotations',
          new HighlightClass(...next.map((value) => value.range))
        );
        registry.set(
          'personal-annotation-active',
          new HighlightClass(
            ...next
              .filter((value) => value.id === activeId)
              .map((value) => value.range)
          )
        );
      }
    };
    const frame = requestAnimationFrame(update);
    const retry = setTimeout(update, 100);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(retry);
      registry?.delete('personal-annotations');
      registry?.delete('personal-annotation-active');
    };
  }, [
    options.editor,
    options.mode,
    options.session,
    options.fallback,
    projection,
    notes,
    activeId,
  ]);
  useEffect(() => {
    const click = (event: MouseEvent) => {
      if (
        !(event.target instanceof Element) ||
        !event.target.closest('.cms-editor.visible [contenteditable]')
      )
        return;
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed) return;
      const matched = ranges.current.find((value) =>
        [...value.range.getClientRects()].some(
          (rect) =>
            event.clientX >= rect.left &&
            event.clientX <= rect.right &&
            event.clientY >= rect.top &&
            event.clientY <= rect.bottom
        )
      );
      if (matched) {
        latest.current.onActivate();
        setOpen(true);
        setActiveId(matched.id);
      }
    };
    document.addEventListener('click', click);
    return () => document.removeEventListener('click', click);
  }, []);
  const locate = (id: string) => {
    setActiveId(id);
    activate();
    const note = notes.find((note) => note.id === id);
    if (!note) return;
    if (options.mode === 'markdown') {
      const location = resolveAnnotationTarget(projection, note.target);
      if (location.state === 'linked') {
        const block = projection.blocks[location.blockIndex];
        const first = block.units[location.localStart],
          last = block.units[location.localEnd - 1];
        const source = sourceEditorFor(
          document.querySelector('.cms-mdx-source')
        );
        source?.focus();
        source?.setSelectionRange(first.sourceStart, last.sourceEnd);
        return;
      }
    }
    const found = ranges.current.find((value) => value.id === id);
    if (found) {
      document
        .querySelector(`[data-yoopta-block-id="${CSS.escape(found.blockId)}"]`)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setMessage('');
    } else if (note.target?.type === 'text')
      setMessage('原文已變更或尚未掛載，批注仍保留；可重新連結原文');
  };
  return {
    open,
    request,
    selection,
    markers,
    activeId,
    message,
    projection,
    start,
    locate,
    reanchor,
    show: () => {
      activate();
      setSelection(undefined);
    },
    close: () => {
      setOpen(false);
      setSelection(undefined);
      setMessage('');
      setReanchor(undefined);
    },
    beginReanchor: (id: string) => {
      setReanchor(id);
      setOpen(false);
      setMessage('請重新選取原文，再按「連結到這段原文」');
    },
  };
}
