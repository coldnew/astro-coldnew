import { ArrowUp, Sparkles, Square, X } from 'lucide-react';
import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { needsAiSettings } from './ai-status';
import { ChatMarkdown } from './ChatMarkdown';
import { DiagramPreview, DiagramSteps } from './DiagramPreview';
import {
  type DiagramResult,
  diagramProgress,
  NO_PROGRESS,
  readDiagram,
} from './diagram-steps';
import {
  actionPrompt,
  type InlineAiAction,
  type InlineAiTarget,
  inlineAiActions,
} from './inline-ai';
import {
  insertMention,
  type MentionPage,
  matchMentionPages,
  mentionAt,
} from './page-mention';
import { AiRequestError, aiRequest } from './ServerSettings';
import { postSse } from './sse-client';

export type InlineAiResult = {
  text: string;
  mdx: string;
  /** An archify diagram preview (AI13); inserting saves it into the page. */
  diagram?: DiagramResult | null;
};
type Place = 'replace' | 'insert';
type Turn = { role: 'user' | 'assistant'; content: string };
type Item = {
  id: string;
  label: string;
  hint?: string;
  disabled?: boolean;
  run: () => void;
};

const NARROW = '(max-width: 640px)';

function useNarrow() {
  const [narrow, setNarrow] = useState(
    () => typeof matchMedia === 'function' && matchMedia(NARROW).matches
  );
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const media = matchMedia(NARROW);
    const change = () => setNarrow(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  return narrow;
}

/** Keeps a fixed element just below a block while the page scrolls. */
function useBlockAnchor(blockId: string) {
  const [rect, setRect] = useState<{
    left: number;
    top: number;
    width: number;
  }>();
  useLayoutEffect(() => {
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const element = document.querySelector<HTMLElement>(
          `[data-yoopta-block-id="${CSS.escape(blockId)}"]`
        );
        if (!element) return;
        const box = element.getBoundingClientRect();
        const width = Math.min(
          Math.max(box.width, 320),
          window.innerWidth - 16
        );
        const left = Math.max(
          8,
          Math.min(box.left, window.innerWidth - width - 8)
        );
        setRect((current) =>
          current?.left === left &&
          current.top === box.bottom &&
          current.width === width
            ? current
            : { left, top: box.bottom, width }
        );
      });
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    window.visualViewport?.addEventListener('resize', measure);
    const observer =
      typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    const editor = document.querySelector('.cms-editor .yoopta-editor');
    if (editor) observer?.observe(editor);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
      window.visualViewport?.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, [blockId]);
  return rect;
}

/** The on-screen keyboard's height, so the phone sheet sits above it. */
function useKeyboardInset(enabled: boolean) {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const view = window.visualViewport;
    if (!enabled || !view) return;
    const update = () =>
      setInset(Math.max(0, window.innerHeight - view.height - view.offsetTop));
    update();
    view.addEventListener('resize', update);
    view.addEventListener('scroll', update);
    return () => {
      view.removeEventListener('resize', update);
      view.removeEventListener('scroll', update);
    };
  }, [enabled]);
  return inset;
}

/**
 * Notion-style inline AI: one prompt below the block, an action list that
 * filters as you type, and a highlighted preview streamed into the page. The
 * preview is not note content: only 取代 or 插入下方 change the note.
 */
export function InlineAi({
  target,
  pageId,
  pagePath,
  onRunStart,
  pages,
  canReplace,
  stale,
  disabled,
  onApply,
  onSaveDraft,
  onClose,
  onOpenSettings,
  onOpenPage,
}: {
  target: InlineAiTarget;
  pageId?: string;
  /** The note's file, where an inserted diagram's attachments go. */
  pagePath?: string;
  /**
   * A request starts: returns the target re-read from the note, which is the
   * baseline a result is checked against.
   */
  onRunStart: () => InlineAiTarget | null;
  pages: MentionPage[];
  canReplace: boolean;
  /** The note changed after inline AI opened. */
  stale: boolean;
  /** Locked, read-only or in conflict. */
  disabled: boolean;
  /** Returns an error message, or '' when the note was changed. */
  onApply: (result: InlineAiResult, place: Place) => string;
  /** Creates a separate private page from a full-document result. */
  onSaveDraft: (result: InlineAiResult) => Promise<string>;
  onClose: (reason: 'discard' | 'applied') => void;
  onOpenSettings: () => void;
  onOpenPage: (id: string) => void;
}) {
  const narrow = useNarrow();
  const anchor = useBlockAnchor(target.blockId);
  const keyboard = useKeyboardInset(narrow);
  const [query, setQuery] = useState('');
  const [phase, setPhase] = useState<'prompt' | 'streaming' | 'done'>('prompt');
  const [preview, setPreview] = useState('');
  const [result, setResult] = useState<InlineAiResult | null>(null);
  const [status, setStatus] = useState('');
  const [progress, setProgress] = useState(NO_PROGRESS);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string }>();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [lastRun, setLastRun] = useState<{
    instruction: string;
    history: Turn[];
    place: Place;
  }>();
  const [refs, setRefs] = useState<MentionPage[]>([]);
  const [submenu, setSubmenu] = useState<InlineAiAction | null>(null);
  const [active, setActive] = useState(0);
  const [mention, setMention] = useState<{
    start: number;
    query: string;
  } | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const floating = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null);
  const runId = useRef(0);

  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    return () => {
      runId.current++;
      abort.current?.abort();
    };
  }, []);

  // The target block stays marked, and keeps room below it for the preview.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the box to measure appears once anchored and changes with the phone layout.
  useLayoutEffect(() => {
    const element = document.querySelector<HTMLElement>(
      `[data-yoopta-block-id="${CSS.escape(target.blockId)}"]`
    );
    element?.setAttribute('data-inline-ai-target', target.kind);
    const selected =
      target.kind === 'blocks'
        ? (target.blockIds ?? [])
            .map((id) =>
              document.querySelector<HTMLElement>(
                `[data-yoopta-block-id="${CSS.escape(id)}"]`
              )
            )
            .filter((block) => block !== null)
        : [];
    for (const block of selected)
      block.setAttribute('data-inline-ai-selected', '');
    const box = floating.current;
    const reserve = () => {
      document.body.style.setProperty(
        '--inline-ai-space',
        `${(box?.offsetHeight ?? 0) + 8}px`
      );
    };
    reserve();
    const observer =
      box && typeof ResizeObserver === 'function'
        ? new ResizeObserver(reserve)
        : null;
    if (box) observer?.observe(box);
    return () => {
      observer?.disconnect();
      element?.removeAttribute('data-inline-ai-target');
      for (const block of selected)
        block.removeAttribute('data-inline-ai-selected');
      document.body.style.removeProperty('--inline-ai-space');
    };
  }, [
    target.blockId,
    target.blockIds,
    target.kind,
    anchor !== undefined,
    narrow,
  ]);

  // The selected words stay highlighted while the prompt has focus.
  useEffect(() => {
    if (target.kind !== 'selection') return;
    const highlights = (
      CSS as unknown as {
        highlights?: Map<string, unknown>;
      }
    ).highlights;
    const HighlightClass = (
      window as unknown as { Highlight?: new (range: Range) => unknown }
    ).Highlight;
    const selection = window.getSelection();
    if (!highlights || !HighlightClass || !selection?.rangeCount) return;
    const range = selection.getRangeAt(0).cloneRange();
    if (range.collapsed) return;
    highlights.set('inline-ai-target', new HighlightClass(range));
    return () => {
      highlights.delete('inline-ai-target');
    };
  }, [target.kind]);

  const run = useCallback(
    async (instruction: string, history: Turn[], place: Place) => {
      if (disabled) return;
      const fresh = onRunStart();
      if (!fresh) return;
      const id = ++runId.current;
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;
      setPhase('streaming');
      setPreview('');
      setResult(null);
      setProgress(NO_PROGRESS);
      setStatus('思考中…');
      setError(undefined);
      setQuery('');
      setSubmenu(null);
      setMention(null);
      setLastRun({ instruction, history, place });
      let text = '';
      try {
        let done: InlineAiResult | null = null;
        await postSse(
          '/api/workspace/ai/inline',
          {
            instruction,
            kind: fresh.kind,
            target: fresh.text,
            document: fresh.body,
            pageId: pageId ?? '',
            pageIds: refs.map((page) => page.id),
            history,
          },
          controller.signal,
          (event) => {
            if (id !== runId.current) return;
            if (event.type === 'step') {
              setProgress((current) => diagramProgress(current, event));
            } else if (event.type === 'status') {
              // A new step starts: text streamed before a tool call was not the answer.
              text = '';
              setPreview('');
              setStatus(event.label ?? '');
            } else if (event.type === 'delta' && event.text) {
              text += event.text;
              setPreview(text);
              setStatus('');
            } else if (
              event.type === 'done' &&
              typeof event.text === 'string'
            ) {
              done = {
                text: event.text,
                mdx: typeof event.mdx === 'string' ? event.mdx : event.text,
                diagram: readDiagram(event.diagram),
              };
            }
          }
        );
        if (id !== runId.current) return;
        const finished = done as InlineAiResult | null;
        if (!finished) throw new Error('AI 沒有回覆，請再試一次');
        setResult(finished);
        setPreview(finished.text);
        setTurns([
          ...history,
          { role: 'user', content: instruction },
          { role: 'assistant', content: finished.text },
        ]);
        setPhase('done');
        setActive(0);
      } catch (reason) {
        if (id !== runId.current) return;
        if (controller.signal.aborted) {
          setError({ message: '已停止，沒有修改筆記' });
        } else {
          setError({
            message: reason instanceof Error ? reason.message : String(reason),
            code: reason instanceof AiRequestError ? reason.code : undefined,
          });
        }
        setPreview(result?.text ?? '');
        setPhase(result ? 'done' : 'prompt');
        // Nothing came back: the instruction returns to the box for a retry.
        if (!result) setQuery((current) => current || instruction);
      } finally {
        if (id === runId.current) {
          setStatus('');
          abort.current = null;
          // Back to the prompt, unless the user has moved on (e.g. into the note).
          requestAnimationFrame(() => {
            const active = document.activeElement;
            if (
              !active ||
              active === document.body ||
              active.closest('.cms-inline-ai, .cms-inline-ai-sheet')
            )
              input.current?.focus({ preventScroll: true });
          });
        }
      }
    },
    [disabled, onRunStart, pageId, refs, result]
  );

  const send = (instruction: string, place: Place) => {
    const value = instruction.trim();
    if (!value || phase === 'streaming') return;
    // A follow-up changes the same preview; the first request starts fresh.
    void run(value, phase === 'done' ? turns : [], place);
  };
  const apply = (place: Place) => {
    if (!result || stale || disabled) return;
    if (result.diagram) {
      void insertDiagram(result.diagram);
      return;
    }
    const message = onApply(result, place);
    if (message) setError({ message });
    else onClose('applied');
  };
  const saveDraft = async () => {
    if (!result || stale || disabled || saving) return;
    setSaving(true);
    setError(undefined);
    try {
      const message = await onSaveDraft(result);
      if (message) setError({ message });
      else onClose('applied');
    } catch (reason) {
      setError({
        message: reason instanceof Error ? reason.message : String(reason),
      });
    } finally {
      setSaving(false);
    }
  };
  /** Saves the preview into the page's folder, then inserts its block. */
  const insertDiagram = async (diagram: DiagramResult) => {
    if (saving || !pagePath) return;
    setSaving(true);
    setError(undefined);
    try {
      const saved = await aiRequest<{ mdx: string }>('ai/diagram/save', {
        id: diagram.id,
        path: pagePath,
      });
      const message = onApply(
        { text: result?.text ?? '', mdx: saved.mdx },
        'insert'
      );
      if (message) setError({ message });
      else onClose('applied');
    } catch (reason) {
      setError({
        message: reason instanceof Error ? reason.message : String(reason),
      });
    } finally {
      setSaving(false);
    }
  };
  const discard = () => {
    runId.current++;
    abort.current?.abort();
    onClose('discard');
  };

  const mentionItems = mention
    ? matchMentionPages(
        pages,
        mention.query,
        [pageId ?? '', ...refs.map((page) => page.id)].filter(Boolean)
      )
    : [];
  const fallbackPlace: Place =
    lastRun?.place ?? (target.kind === 'selection' ? 'replace' : 'insert');
  let items: Item[] = [];
  const ask: Item[] =
    query.trim() && phase !== 'streaming'
      ? [
          {
            id: 'ask',
            label: `${phase === 'done' ? '調整' : '詢問 AI'}：「${query.trim().slice(0, 40)}」`,
            hint: 'Enter',
            disabled,
            run: () => send(query, fallbackPlace),
          },
        ]
      : [];
  if (mention) {
    items = mentionItems.map((page) => ({
      id: `page:${page.id}`,
      label: `${page.icon ? `${page.icon} ` : ''}${page.title || '未命名頁面'}`,
      hint: '加入參考',
      run: () => {
        const next = insertMention(query, mention, page.title);
        setQuery(next.text);
        setRefs((current) => [...current, page]);
        setMention(null);
        requestAnimationFrame(() => {
          input.current?.focus();
          input.current?.setSelectionRange(next.caret, next.caret);
        });
      },
    }));
  } else if (phase === 'prompt' && submenu) {
    items = (submenu.options ?? []).map((option) => ({
      id: `${submenu.id}:${option.id}`,
      label: `${submenu.label}：${option.label}`,
      run: () =>
        send(
          actionPrompt(submenu, option.id),
          target.kind === 'empty' ? 'insert' : submenu.place
        ),
    }));
  } else if (phase === 'prompt') {
    items = inlineAiActions(target.kind, query).map((action) => ({
      id: action.id,
      label: action.label,
      hint: action.options ? '›' : undefined,
      run: () => {
        if (action.options) {
          setSubmenu(action);
          setQuery('');
          setActive(0);
          return;
        }
        send(
          actionPrompt(action),
          target.kind === 'empty' ? 'insert' : action.place
        );
      },
    }));
  } else if (phase === 'done') {
    const replace: Item = {
      id: 'replace',
      label:
        target.kind === 'selection'
          ? '取代選取文字'
          : target.kind === 'blocks'
            ? '取代所選區塊'
            : '取代區塊',
      disabled: stale || disabled || !canReplace,
      run: () => apply('replace'),
    };
    const insert: Item = {
      id: 'insert',
      label: target.kind === 'empty' ? '插入' : '插入下方',
      disabled: stale || disabled,
      run: () => apply('insert'),
    };
    const primary =
      target.kind === 'document'
        ? [
            {
              id: 'save-draft',
              label: '另存為私人草稿',
              disabled: stale || disabled || saving,
              run: () => void saveDraft(),
            },
          ]
        : result?.diagram
          ? [
              {
                ...insert,
                label: '插入下方',
                disabled: insert.disabled || saving,
              },
            ]
          : target.kind !== 'empty' &&
              canReplace &&
              lastRun?.place === 'replace'
            ? [replace, insert]
            : target.kind !== 'empty' && canReplace
              ? [insert, replace]
              : [insert];
    items = [
      ...primary,
      {
        id: 'retry',
        label: '再試一次',
        disabled,
        run: () =>
          lastRun &&
          void run(lastRun.instruction, lastRun.history, lastRun.place),
      },
      ...(result?.diagram
        ? []
        : [
            {
              id: 'refine',
              label: '繼續調整',
              run: () => input.current?.focus(),
            },
          ]),
      { id: 'discard', label: '捨棄', run: discard },
    ];
  }
  if (!mention) items = [...ask, ...items];
  const enabledIndexes = items
    .map((item, index) => (item.disabled ? -1 : index))
    .filter((index) => index >= 0);
  const highlighted = enabledIndexes.includes(active)
    ? active
    : (enabledIndexes[0] ?? -1);
  const move = (step: number) => {
    if (!enabledIndexes.length) return;
    const at = enabledIndexes.indexOf(highlighted);
    setActive(
      enabledIndexes[
        (at + step + enabledIndexes.length) % enabledIndexes.length
      ]
    );
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Keys that confirm an IME candidate belong to the IME.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (phase === 'streaming') return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!items.length) return;
      event.preventDefault();
      move(event.key === 'ArrowDown' ? 1 : -1);
      return;
    }
    if (event.key === 'Backspace' && !query && submenu) {
      event.preventDefault();
      setSubmenu(null);
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      items[highlighted]?.run();
    }
  };
  const onDialogKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (
      event.key !== 'Escape' ||
      event.nativeEvent.isComposing ||
      event.keyCode === 229
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    discard();
  };

  const settingsError = error && needsAiSettings(error.code);
  const busy = phase === 'streaming';
  const placeholder = busy
    ? 'AI 撰寫中…'
    : phase === 'done'
      ? '告訴 AI 要怎麼調整…'
      : submenu
        ? `選擇${submenu.label}方式…`
        : target.kind === 'document'
          ? '詢問整篇文章或請 AI 寫另一版本…'
          : target.kind === 'empty'
            ? '請 AI 撰寫任何內容…（@ 加入頁面）'
            : '請 AI 編輯或改寫…（@ 加入頁面）';

  const diagram = phase === 'done' ? result?.diagram : null;
  const previewBox =
    preview || status || progress.at >= 0 ? (
      <div
        className="cms-inline-ai-preview"
        data-stale={stale ? 'true' : undefined}
        aria-live="polite"
        aria-busy={busy}
        role="region"
        aria-label="AI 預覽"
      >
        {progress.at >= 0 && <DiagramSteps progress={progress} />}
        {diagram ? (
          <DiagramPreview diagram={diagram} height={narrow ? 320 : 420} />
        ) : preview ? (
          <ChatMarkdown
            text={preview}
            onOpenPage={onOpenPage}
            pagePath={pagePath}
          />
        ) : null}
        {status && <p className="cms-inline-ai-status">{status}</p>}
      </div>
    ) : null;

  const prompt = (
    <div className="cms-inline-ai-prompt">
      {target.kind === 'document' && (
        <p className="cms-inline-ai-scope">以整篇文章為範圍；結果先預覽</p>
      )}
      {target.kind === 'blocks' && (
        <p className="cms-inline-ai-scope">
          以所選 {target.blockIds?.length ?? 0} 個區塊為範圍
        </p>
      )}
      <div className="cms-inline-ai-bar">
        <Sparkles size={16} aria-hidden="true" className="cms-inline-ai-icon" />
        <div className="cms-inline-ai-field">
          {refs.length > 0 && (
            <ul className="cms-inline-ai-refs" aria-label="參考頁面">
              {refs.map((page) => (
                <li key={page.id}>
                  {page.title || '未命名頁面'}
                  <button
                    type="button"
                    aria-label={`移除參考 ${page.title || '未命名頁面'}`}
                    onClick={() =>
                      setRefs((current) =>
                        current.filter((item) => item.id !== page.id)
                      )
                    }
                  >
                    <X size={11} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <textarea
            ref={input}
            rows={1}
            value={query}
            readOnly={busy}
            disabled={disabled}
            aria-label="詢問 AI"
            role="combobox"
            aria-expanded={items.length > 0}
            aria-controls="cms-inline-ai-menu"
            aria-activedescendant={
              highlighted >= 0 && items[highlighted]
                ? `cms-inline-ai-item-${items[highlighted].id}`
                : undefined
            }
            placeholder={disabled ? '這篇筆記目前無法編輯' : placeholder}
            onChange={(event) => {
              const value = event.target.value;
              setQuery(value);
              setActive(0);
              setError(undefined);
              setMention(
                mentionAt(value, event.target.selectionStart ?? value.length)
              );
            }}
            onKeyDown={onKeyDown}
          />
        </div>
        {busy ? (
          <button
            type="button"
            className="cms-inline-ai-send"
            aria-label="停止"
            onClick={() => abort.current?.abort()}
          >
            <Square size={13} aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            className="cms-inline-ai-send"
            aria-label="送出"
            disabled={!query.trim() || disabled}
            onClick={() => send(query, fallbackPlace)}
          >
            <ArrowUp size={15} aria-hidden="true" />
          </button>
        )}
      </div>
      {(error || stale) && (
        <p className="cms-inline-ai-error" role="alert">
          {stale && phase === 'done'
            ? '筆記已變更，請再試一次以取得最新結果。'
            : error?.message}
          {settingsError && (
            <button type="button" onClick={onOpenSettings}>
              開啟 AI 設定
            </button>
          )}
        </p>
      )}
      {items.length > 0 && !busy && (
        <div
          id="cms-inline-ai-menu"
          className="cms-inline-ai-menu"
          role="listbox"
          aria-label={
            mention
              ? '加入參考頁面'
              : phase === 'done'
                ? 'AI 結果操作'
                : 'AI 動作'
          }
        >
          {items.map((item, index) => (
            <button
              key={item.id}
              id={`cms-inline-ai-item-${item.id}`}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={index === highlighted}
              disabled={item.disabled}
              onMouseDown={(event) => event.preventDefault()}
              onMouseMove={() =>
                !item.disabled && index !== active && setActive(index)
              }
              onClick={() => item.run()}
            >
              <span>{item.label}</span>
              {item.hint && <small>{item.hint}</small>}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  if (!anchor) return null;
  return createPortal(
    <>
      <div
        ref={floating}
        className="cms-inline-ai"
        data-phase={phase}
        data-narrow={narrow ? 'true' : undefined}
        style={{
          left: anchor.left,
          top: anchor.top + 4,
          width: anchor.width,
        }}
        role="dialog"
        aria-label="✦ AI"
        onKeyDown={onDialogKeyDown}
      >
        {previewBox}
        {!narrow && prompt}
      </div>
      {narrow && (
        <div
          className="cms-inline-ai-sheet"
          style={{ bottom: keyboard }}
          role="dialog"
          aria-label="✦ AI 提示"
          onKeyDown={onDialogKeyDown}
        >
          {prompt}
        </div>
      )}
    </>,
    document.body
  );
}
