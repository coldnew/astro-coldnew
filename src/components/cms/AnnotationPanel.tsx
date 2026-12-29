import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  createTextTarget,
  projectAnnotationText,
  resolveAnnotationTarget,
} from '../../lib/annotation-projection.mjs';
import {
  createAnnotation,
  readAnnotations,
  reviseAnnotation,
} from '../../lib/annotations.mjs';
import { InlineLinks, inlineLinkParts } from '../InlineLinks';
import { annotationPasteWithLinks } from './annotation-clipboard';
import {
  annotationDraftCanApply,
  annotationDraftSaved,
  annotationRecordKey as recordKey,
} from './annotation-drafts';
import type { AnnotationTarget } from './annotation-editor';
import { uniqueId } from './browser-utils';
import {
  browserDraftStore,
  draftKey,
  draftSession,
  type NoteDraft,
} from './note-drafts';

export type AnnotationRequest = {
  key: number;
  pageId: string;
  target: AnnotationTarget;
  editId?: string;
  reanchorId?: string;
};
type Composer = {
  kind: 'annotation-composer';
  id: string;
  text: string;
  target: AnnotationTarget;
  base?: string;
  submittedRecord?: string;
  submitted?: boolean;
  attempted?: boolean;
};
type Props = {
  open: boolean;
  pageId: string;
  workspaceId: string;
  values: unknown[];
  savedValues: unknown[];
  markdown: string;
  format: 'md' | 'mdx';
  disabled: boolean;
  saving: boolean;
  saveError?: string;
  request?: AnnotationRequest;
  activeId?: string;
  onChange: (values: unknown[]) => void;
  onLocate: (id: string) => void;
  onReanchor: (id: string) => void;
  onClose: () => void;
  tools?: React.ReactNode;
};
export function AnnotationPanel(props: Props) {
  const notes = useMemo(() => readAnnotations(props.values), [props.values]);
  const projection = useMemo(
    () => projectAnnotationText(props.markdown, props.format),
    [props.markdown, props.format]
  );
  const [filter, setFilter] = useState<'open' | 'resolved' | 'unanchored'>(
    'open'
  );
  const [draft, setDraftState] = useState<Composer | null>(null);
  const [offer, setOffer] = useState<NoteDraft>();
  const [pending, setPending] = useState<Composer>();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [linking, setLinking] = useState(false);
  const [selectionReady, setSelectionReady] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState('');
  const [deleted, setDeleted] = useState<{
    raw: unknown;
    index: number;
    id: string;
  }>();
  const store = useMemo(browserDraftStore, []);
  const session = useMemo(() => draftSession(), []);
  const page = `annotation:${props.workspaceId}:${props.pageId}`;
  const key = draftKey(page, session);
  const journal = `notes-annotation-composer:${key}`;
  // A synchronous per-tab recovery copy covers reload before IDB commits.
  const setDraft = useCallback(
    (next: Composer | null) => {
      setError('');
      try {
        if (next?.text) sessionStorage.setItem(journal, JSON.stringify(next));
        else sessionStorage.removeItem(journal);
      } catch {
        setError('無法寫入快速復原草稿，請等待本機儲存完成再關閉。');
      }
      setDraftState(next);
    },
    [journal]
  );
  const latest = useRef({ draft, ready });
  latest.current = { draft, ready };
  const input = useRef<HTMLTextAreaElement>(null);
  const linkInput = useRef<HTMLInputElement>(null);
  const linkRange = useRef<{ start: number; end: number } | undefined>(
    undefined
  );
  const linkApplyRange = useRef<{ start: number; end: number } | undefined>(
    undefined
  );
  const panel = useRef<HTMLElement>(null);
  const seen = useRef<number | undefined>(undefined);
  const savedValues = useRef(props.savedValues);
  savedValues.current = props.savedValues;
  const restoreDraft = useCallback(
    (restored: Composer) => {
      const confirmed = annotationDraftSaved(restored, savedValues.current);
      setDraft({ ...restored, submitted: confirmed });
      if (restored.attempted && !confirmed)
        setNotice('上次批注儲存尚未確認，想法已還原；請檢查後重新儲存。');
    },
    [setDraft]
  );
  const composingId = draft && !draft.submitted ? draft.id : undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: A different draft must discard the previous text selection and link dialog.
  useEffect(() => {
    setLinking(false);
    setSelectionReady(false);
    setLinkError('');
    linkRange.current = undefined;
    linkApplyRange.current = undefined;
  }, [composingId]);
  useEffect(() => {
    if (!composingId) return;
    const rememberSelection = () => {
      const area = input.current;
      if (
        area &&
        document.activeElement === area &&
        area.selectionStart !== area.selectionEnd
      ) {
        linkRange.current = {
          start: area.selectionStart,
          end: area.selectionEnd,
        };
        setSelectionReady(true);
      }
    };
    document.addEventListener('selectionchange', rememberSelection);
    return () =>
      document.removeEventListener('selectionchange', rememberSelection);
  }, [composingId]);
  const captureLinkSelection = () => {
    const area = input.current;
    if (area && area.selectionStart !== area.selectionEnd)
      linkApplyRange.current = {
        start: area.selectionStart,
        end: area.selectionEnd,
      };
  };
  const openLinkEditor = () => {
    const area = input.current;
    if (!area || !draft) return;
    const direct = {
      start: area.selectionStart,
      end: area.selectionEnd,
    };
    const range =
      linkApplyRange.current ??
      (direct.start !== direct.end ? direct : (linkRange.current ?? direct));
    if (range.start === range.end) {
      setLinkError('先選取要加入連結的文字。');
      area.focus();
      return;
    }
    const selected = draft.text.slice(range.start, range.end);
    if (
      !selected ||
      selected.includes('[') ||
      selected.includes(']') ||
      selected.includes('\n')
    ) {
      setLinkError('請選取不含換行或中括號的文字。');
      area.focus();
      return;
    }
    linkRange.current = range;
    linkApplyRange.current = range;
    setLinkError('');
    setLinking(true);
    requestAnimationFrame(() => linkInput.current?.focus());
  };
  const applyLink = () => {
    if (!draft || !linkApplyRange.current) return;
    let href: string;
    try {
      const url = new URL(linkUrl.trim());
      if (!['http:', 'https:'].includes(url.protocol) || !url.hostname)
        throw new Error('網址必須以 http:// 或 https:// 開頭。');
      href = url.href.replaceAll(')', '%29');
    } catch {
      setLinkError('請輸入有效的 http:// 或 https:// 網址。');
      return;
    }
    const { start, end } = linkApplyRange.current;
    const linked = `[${draft.text.slice(start, end)}](${href})`;
    setDraft({
      ...draft,
      text: draft.text.slice(0, start) + linked + draft.text.slice(end),
    });
    setLinking(false);
    setSelectionReady(false);
    setLinkUrl('');
    setLinkError('');
    linkRange.current = undefined;
    linkApplyRange.current = undefined;
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(
        start + linked.length,
        start + linked.length
      );
    });
  };
  useEffect(() => {
    if (!props.open || !composingId) return;
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [props.open, composingId]);
  useEffect(() => {
    if (!props.open) return;
    const viewport = window.visualViewport;
    const update = () => {
      const element = panel.current;
      if (!element || !window.matchMedia('(max-width:767px)').matches) return;
      element.style.setProperty(
        '--annotation-viewport-height',
        `${viewport?.height ?? innerHeight}px`
      );
      element.style.setProperty(
        '--annotation-viewport-bottom',
        `${Math.max(0, innerHeight - ((viewport?.height ?? innerHeight) + (viewport?.offsetTop ?? 0)))}px`
      );
    };
    update();
    viewport?.addEventListener('resize', update);
    viewport?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      viewport?.removeEventListener('resize', update);
      viewport?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [props.open]);
  useEffect(() => {
    let current = true;
    store
      .list()
      .then((items) => {
        if (!current) return;
        const found = items
          .filter(
            (item) =>
              item.page === page && item.form.kind === 'annotation-composer'
          )
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        const own = found.find((item) => item.session === session);
        let recovery: Composer | undefined;
        try {
          const value = JSON.parse(sessionStorage.getItem(journal) ?? 'null');
          if (
            value?.kind === 'annotation-composer' &&
            typeof value.id === 'string' &&
            typeof value.text === 'string' &&
            value.target
          )
            recovery = value;
        } catch {
          /* IndexedDB remains the durable fallback. */
        }
        const restored = recovery ?? (own?.form as Composer | undefined);
        if (restored) restoreDraft(restored);
        else setOffer(found[0]);
        setReady(true);
      })
      .catch(() => {
        if (current) {
          setReady(true);
          setError('無法讀取本機批注草稿');
        }
      });
    return () => {
      current = false;
    };
  }, [store, page, session, journal, restoreDraft]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: schedule writes on draft changes, flush the latest value on pagehide.
  useEffect(() => {
    const flush = () => {
      if (!latest.current.ready) return;
      const draft = latest.current.draft;
      const operation = draft?.text
        ? store.put({
            key,
            page,
            session,
            workspaceId: props.workspaceId,
            path: '',
            markdown: '',
            form: draft,
            updatedAt: new Date().toISOString(),
          })
        : store.delete(key);
      void operation
        .then(() => {
          if (store.isPersistent?.() === false && draft?.text)
            setError('草稿目前只能保留在記憶體，請不要關閉本頁。');
        })
        .catch(() => setError('無法暫存批注草稿，請先複製文字。'));
    };
    flush();
    addEventListener('pagehide', flush);
    return () => {
      removeEventListener('pagehide', flush);
      flush();
    };
  }, [store, key, page, session, props.workspaceId, draft]);
  useEffect(() => {
    const request = props.request;
    if (
      !ready ||
      !request ||
      request.pageId !== props.pageId ||
      seen.current === request.key
    )
      return;
    seen.current = request.key;
    const old = notes.find(
      (note) => note.id === (request.editId ?? request.reanchorId)
    );
    setFilter(old?.resolved ? 'resolved' : 'open');
    const next: Composer = {
      kind: 'annotation-composer',
      id: old?.id ?? uniqueId(),
      text: old?.text ?? '',
      target: request.target,
      base: old ? recordKey(old.raw) : undefined,
    };
    if (draft?.text && !draft.submitted) setPending(next);
    else {
      setDraft(next);
      setError('');
      requestAnimationFrame(() => input.current?.focus());
    }
  }, [props.request, props.pageId, ready, notes, draft, setDraft]);
  useEffect(() => {
    if (!draft?.submitted) return;
    const local = props.values.find(
      (value) =>
        value &&
        typeof value === 'object' &&
        'id' in value &&
        value.id === draft.id
    );
    const saved = props.savedValues.find(
      (value) =>
        value &&
        typeof value === 'object' &&
        'id' in value &&
        value.id === draft.id
    );
    if (local && saved && annotationDraftSaved(draft, [saved])) {
      setDraft(null);
      setNotice('批注已儲存');
    } else if (props.saveError && !props.saving) {
      setDraft({ ...draft, submitted: false });
      setError('批注尚未存到檔案，草稿已保留。請修復儲存問題後重試。');
    }
  }, [
    draft,
    props.values,
    props.savedValues,
    props.saveError,
    props.saving,
    setDraft,
  ]);
  useEffect(() => {
    if (!props.open || !props.activeId) return;
    const note = notes.find((note) => note.id === props.activeId);
    if (note) setFilter(note.resolved ? 'resolved' : 'open');
    requestAnimationFrame(() =>
      panel.current
        ?.querySelector<HTMLElement>(
          `[data-annotation-id="${CSS.escape(props.activeId ?? '')}"]`
        )
        ?.scrollIntoView({ block: 'nearest' })
    );
  }, [props.open, props.activeId, notes]);
  const location = (note: ReturnType<typeof readAnnotations>[number]) =>
    resolveAnnotationTarget(projection, note.target);
  const visible = notes
    .filter(
      (note) =>
        !note.supported ||
        (filter === 'unanchored'
          ? ['missing', 'ambiguous', 'unsupported'].includes(
              location(note).state
            )
          : filter === 'resolved'
            ? note.resolved
            : !note.resolved)
    )
    .sort((a, b) => {
      const first = location(a),
        second = location(b);
      const firstPosition =
        first.state === 'linked' ? first.start : Number.POSITIVE_INFINITY;
      const secondPosition =
        second.state === 'linked' ? second.start : Number.POSITIVE_INFINITY;
      return firstPosition - secondPosition || a.index - b.index;
    });
  function commit() {
    if (!draft || props.disabled || props.saving || !projection.valid) return;
    try {
      let target = draft.target;
      if (target.type === 'text') {
        const current = resolveAnnotationTarget(projection, target);
        if (current.state !== 'linked')
          throw new Error('原文已變更，請重新選取位置；想法仍保留在草稿。');
        target = createTextTarget(projection, current.start, current.end);
      }
      const current = notes.find((note) => note.id === draft.id);
      if (!annotationDraftCanApply(draft, current?.raw))
        throw new Error('這則批注已有其他修改，請先檢查；草稿已保留。');
      // Retrying unchanged content must keep the original submitted timestamp/record.
      const unchanged =
        current?.text === draft.text &&
        JSON.stringify(current.target) === JSON.stringify(target);
      const next = unchanged
        ? props.values
        : current
          ? reviseAnnotation(props.values, draft.id, {
              text: draft.text,
              target,
            })
          : [
              ...props.values,
              createAnnotation({ id: draft.id, text: draft.text, target }),
            ];
      props.onChange(next);
      setDraft({
        ...draft,
        target,
        submitted: true,
        attempted: true,
        submittedRecord: recordKey(
          next.find(
            (entry: unknown) =>
              entry &&
              typeof entry === 'object' &&
              'id' in entry &&
              entry.id === draft.id
          )
        ),
      });
      setError('');
      setNotice('批注待儲存；收到伺服器確認後才會標記完成。');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '無法儲存批注');
    }
  }
  if (!props.open) return null;
  return createPortal(
    <aside
      ref={panel}
      className={`cms-annotation-rail${expanded ? ' expanded' : ''}`}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          props.onClose();
        }
      }}
      aria-label="個人批注"
    >
      {props.tools}
      <header>
        <strong>
          個人批注{' '}
          <small>
            {notes.filter((note) => note.supported && !note.resolved).length}
          </small>
        </strong>
        <button
          type="button"
          className="cms-annotation-expand"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? '縮小' : '展開'}
        </button>
        <button type="button" aria-label="關閉批注" onClick={props.onClose}>
          ×
        </button>
      </header>
      <nav aria-label="批注篩選">
        {(['open', 'resolved', 'unanchored'] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {
              { open: '未完成', resolved: '已完成', unanchored: '待定位' }[
                value
              ]
            }
          </button>
        ))}
      </nav>
      <div className="cms-annotation-list">
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
        {offer && (
          <section>
            <p>此裝置有其他會話的批注草稿。</p>
            <button
              type="button"
              onClick={() => {
                restoreDraft(offer.form as Composer);
                setOffer(undefined);
              }}
            >
              還原批注草稿
            </button>
            <button type="button" onClick={() => setOffer(undefined)}>
              暫不還原
            </button>
          </section>
        )}
        {pending && (
          <section>
            <p>已有未儲存的想法。要保留原草稿，還是切換到新的位置？</p>
            <button type="button" onClick={() => setPending(undefined)}>
              繼續原草稿
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft(pending);
                setPending(undefined);
              }}
            >
              捨棄草稿並切換
            </button>
          </section>
        )}
        {draft && !draft.submitted && (
          <section className="cms-annotation-composer" aria-label="編輯批注">
            <small>
              {draft.target.type === 'page' ? '整頁備忘' : '關於這段原文'}
            </small>
            {draft.target.type === 'text' && (
              <blockquote>{draft.target.quote.exact}</blockquote>
            )}
            <label>
              寫下你的想法
              <textarea
                ref={input}
                aria-label="批注想法"
                value={draft.text}
                disabled={props.disabled}
                onChange={(event) => {
                  linkRange.current = undefined;
                  linkApplyRange.current = undefined;
                  setSelectionReady(false);
                  setDraft({ ...draft, text: event.target.value });
                }}
                onSelect={(event) => {
                  const { selectionStart: start, selectionEnd: end } =
                    event.currentTarget;
                  if (start !== end) {
                    linkRange.current = { start, end };
                    setSelectionReady(true);
                  }
                }}
                onContextMenu={() => {
                  captureLinkSelection();
                  if (linkRange.current || linkApplyRange.current)
                    setSelectionReady(true);
                }}
                onKeyDown={(event) => {
                  if (
                    event.key.toLowerCase() === 'k' &&
                    (event.metaKey || event.ctrlKey) &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    event.stopPropagation();
                    openLinkEditor();
                  }
                }}
                onPaste={(event) => {
                  const linked = annotationPasteWithLinks(
                    event.clipboardData.getData('text/plain'),
                    event.clipboardData.getData('text/html')
                  );
                  if (linked === null) return;
                  event.preventDefault();
                  // The box's own value: right after an edit, `draft` may not have re-rendered yet.
                  const {
                    value,
                    selectionStart: start,
                    selectionEnd: end,
                  } = event.currentTarget;
                  setDraft({
                    ...draft,
                    text: value.slice(0, start) + linked + value.slice(end),
                  });
                  const caret = start + linked.length;
                  requestAnimationFrame(() =>
                    input.current?.setSelectionRange(caret, caret)
                  );
                }}
              />
            </label>
            <button
              type="button"
              className={`cms-annotation-link-button${selectionReady ? ' selected' : ''}`}
              disabled={props.disabled}
              onPointerDownCapture={captureLinkSelection}
              onTouchStartCapture={captureLinkSelection}
              onMouseDown={(event) => event.preventDefault()}
              onClick={openLinkEditor}
            >
              🔗 加入連結（⌘/Ctrl+K）
            </button>
            {inlineLinkParts(draft.text).some((part) => part.href) && (
              <section
                className="cms-annotation-link-preview"
                aria-label="批注連結預覽"
              >
                <InlineLinks text={draft.text} />
              </section>
            )}
            {linking && (
              <form
                className="cms-annotation-link-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  applyLink();
                }}
              >
                <label>
                  連結網址
                  <input
                    ref={linkInput}
                    type="url"
                    aria-label="批注連結網址"
                    placeholder="https://example.com"
                    value={linkUrl}
                    onChange={(event) => setLinkUrl(event.target.value)}
                  />
                </label>
                <button type="submit">套用連結</button>
                <button
                  type="button"
                  onClick={() => {
                    setLinking(false);
                    linkApplyRange.current = undefined;
                  }}
                >
                  取消連結
                </button>
              </form>
            )}
            {linkError && <p role="alert">{linkError}</p>}
            {draft.target.type === 'text' &&
              resolveAnnotationTarget(projection, draft.target).state !==
                'linked' && (
                <p role="alert">
                  原文已變更，草稿仍保留。請重新選取原文或改成整頁備忘。
                </p>
              )}
            <div>
              <button
                type="button"
                onClick={() => {
                  if (draft.attempted) props.onClose();
                  else {
                    setDraft(null);
                    setNotice('');
                  }
                }}
              >
                {draft.attempted ? '保留草稿並關閉' : '取消'}
              </button>
              {draft.target.type === 'text' && (
                <button
                  type="button"
                  onClick={() =>
                    setDraft({ ...draft, target: { type: 'page' } })
                  }
                >
                  改為整頁備忘
                </button>
              )}
              <button
                type="button"
                disabled={
                  props.disabled ||
                  props.saving ||
                  !draft.text.trim() ||
                  !projection.valid ||
                  (draft.target.type === 'text' &&
                    resolveAnnotationTarget(projection, draft.target).state !==
                      'linked')
                }
                onClick={commit}
              >
                儲存批注
              </button>
            </div>
          </section>
        )}
        {draft?.submitted && (
          <p role="status">批注待儲存，未確認前仍保留本機草稿。</p>
        )}
        {visible.length === 0 && !draft && (
          <p className="cms-annotation-empty">
            選取正文的一段文字，就能留下想法。整篇文章的想法也可以新增整頁備忘。
          </p>
        )}
        {visible.map((note) =>
          !note.supported ? (
            <details key={`unsupported-${note.index}`}>
              <summary>保留的批注資料（無法安全修改）</summary>
              <pre>{JSON.stringify(note.raw, null, 2)}</pre>
            </details>
          ) : (
            <article
              key={note.id}
              data-annotation-id={note.id}
              className={`cms-annotation-card${props.activeId === note.id ? ' active' : ''}`}
              aria-label={
                note.target?.type === 'text'
                  ? `關於：${note.target.quote.exact}`
                  : '整頁備忘'
              }
            >
              <div className="cms-annotation-meta">
                <span>
                  我 · {note.target?.type === 'text' ? '段落批注' : '整頁備忘'}
                </span>
                <small>{note.exported ? '將供讀者閱讀' : '僅自己'}</small>
                <button
                  type="button"
                  disabled={props.disabled}
                  aria-label={note.resolved ? '重新開啟批注' : '完成批注'}
                  onClick={() => {
                    props.onChange(
                      reviseAnnotation(props.values, note.id, {
                        status: note.resolved ? 'open' : 'resolved',
                      })
                    );
                    setNotice(
                      note.resolved
                        ? '已重新開啟批注'
                        : '已完成，可在「已完成」找回'
                    );
                  }}
                >
                  {note.resolved ? '↶' : '✓'}
                </button>
                <details>
                  <summary aria-label="批注操作">⋯</summary>
                  <div
                    onClickCapture={(event) => {
                      if ((event.target as Element).closest('button')) {
                        const menu = event.currentTarget.closest('details');
                        if (menu) menu.open = false;
                      }
                    }}
                  >
                    <button
                      type="button"
                      disabled={props.disabled}
                      onClick={() => {
                        const next: Composer = {
                          kind: 'annotation-composer',
                          id: note.id,
                          text: note.text,
                          target: note.target,
                          base: recordKey(note.raw),
                        };
                        if (draft?.text) setPending(next);
                        else setDraft(next);
                      }}
                    >
                      編輯
                    </button>
                    <button
                      type="button"
                      disabled={props.disabled}
                      onClick={() =>
                        props.onChange(
                          reviseAnnotation(props.values, note.id, {
                            export: !note.exported,
                          })
                        )
                      }
                    >
                      {note.exported ? '移出公開註解' : '納入公開註解'}
                    </button>
                    <button
                      type="button"
                      disabled={props.disabled}
                      onClick={() => {
                        setDeleted({
                          raw: note.raw,
                          index: note.index,
                          id: note.id,
                        });
                        props.onChange(
                          props.values.filter(
                            (_, index) => index !== note.index
                          )
                        );
                      }}
                    >
                      刪除
                    </button>
                  </div>
                </details>
              </div>
              {note.target?.type === 'text' && (
                <button
                  type="button"
                  className="cms-annotation-quote"
                  onClick={() => props.onLocate(note.id)}
                >
                  {note.target.quote.exact}
                </button>
              )}
              <p>
                <InlineLinks text={note.text} />
              </p>
              {note.target?.type === 'text' &&
                location(note).state !== 'linked' && (
                  <div className="cms-annotation-unanchored">
                    原文已變更，尚未定位。
                    <button
                      type="button"
                      disabled={props.disabled}
                      onClick={() => props.onReanchor(note.id)}
                    >
                      重新連結原文
                    </button>
                    <button
                      type="button"
                      disabled={props.disabled}
                      onClick={() =>
                        props.onChange(
                          reviseAnnotation(props.values, note.id, {
                            target: { type: 'page' },
                          })
                        )
                      }
                    >
                      改為整頁備忘
                    </button>
                  </div>
                )}
              <small className="cms-annotation-save-state">
                {props.savedValues.some(
                  (value) => recordKey(value) === recordKey(note.raw)
                )
                  ? '已儲存'
                  : '尚未儲存 · 此裝置草稿'}
              </small>
            </article>
          )
        )}
        {deleted && (
          <div role="status">
            已刪除批注。
            <button
              type="button"
              disabled={
                props.disabled || notes.some((note) => note.id === deleted.id)
              }
              onClick={() => {
                const next = [...props.values];
                next.splice(deleted.index, 0, deleted.raw);
                props.onChange(next);
                setDeleted(undefined);
              }}
            >
              復原刪除批注
            </button>
          </div>
        )}
      </div>
      <footer>
        <button
          type="button"
          disabled={props.disabled || !ready}
          onClick={() => {
            setFilter('open');
            const next: Composer = {
              kind: 'annotation-composer',
              id: uniqueId(),
              text: '',
              target: { type: 'page' },
            };
            if (draft?.text) setPending(next);
            else setDraft(next);
            requestAnimationFrame(() => input.current?.focus());
          }}
        >
          ＋ 新增整頁備忘
        </button>
      </footer>
    </aside>,
    document.body
  );
}
