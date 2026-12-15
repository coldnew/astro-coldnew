import { Plus, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { menuStyle, placeMenu } from './menu-placement';
import { aiRequest } from './ServerSettings';

type TagSuggestion = { tag: string; existing: boolean };
/** The page's text; its workspace picks the AI model and instructions. */
type Source = { title: string; markdown: string; workspaceId?: string };

type Props = {
  tags: string[];
  suggestions: string[];
  sourceKey: string;
  getSource: () => Source;
  disabled: boolean;
  open: boolean;
  onClose: () => void;
  onOpen: () => void;
  onChange: (tags: string[]) => void;
};

export function NoteTags({
  tags,
  suggestions,
  sourceKey,
  getSource,
  disabled,
  open,
  onClose,
  onOpen,
  onChange,
}: Props) {
  const row = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [placement, setPlacement] = useState<ReturnType<
    typeof placeMenu
  > | null>(null);
  const request = useRef<AbortController | null>(null);
  const snapshot = useRef('');
  const [busy, setBusy] = useState(false);
  const [proposals, setProposals] = useState<TagSuggestion[]>([]);
  const [message, setMessage] = useState('');
  const cancel = () => {
    request.current?.abort();
    request.current = null;
    setBusy(false);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: any source or permission change invalidates this proposal.
  useEffect(() => {
    cancel();
    setProposals([]);
    setMessage('');
    return () => {
      request.current?.abort();
    };
  }, [sourceKey, open, disabled]);
  const suggest = async () => {
    if (disabled || !open) return;
    cancel();
    const controller = new AbortController();
    request.current = controller;
    const source = getSource();
    snapshot.current = JSON.stringify(source);
    setBusy(true);
    setMessage('');
    setProposals([]);
    try {
      const result = await aiRequest<{ suggestions: TagSuggestion[] }>(
        'ai/tags',
        {
          ...source,
          tags: tags.slice(0, 50),
          existingTags: suggestions.slice(0, 100),
        },
        controller.signal
      );
      if (controller.signal.aborted) return;
      if (JSON.stringify(getSource()) !== snapshot.current) {
        setMessage('內容已變更，請重新產生建議');
        return;
      }
      setProposals(result.suggestions);
      if (!result.suggestions.length) setMessage('目前沒有其他合適的標籤');
    } catch (error) {
      if (!controller.signal.aborted)
        setMessage(
          error instanceof Error ? error.message : '無法取得標籤建議，請重試'
        );
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  };
  const accept = (tag: string) => {
    if (JSON.stringify(getSource()) !== snapshot.current) {
      setProposals([]);
      setMessage('內容已變更，請重新產生建議');
      return;
    }
    add(tag);
    setProposals((items) => items.filter((item) => item.tag !== tag));
  };
  const selected = [...new Set(tags)];
  const term = query.trim();
  const matches = suggestions
    .filter(
      (tag) =>
        !selected.includes(tag) &&
        tag.toLocaleLowerCase().includes(term.toLocaleLowerCase())
    )
    .slice(0, 12);
  const add = (tag: string) => {
    if (disabled || !tag.trim()) return;
    onChange([...new Set([...selected, tag.trim()])]);
    setQuery('');
    input.current?.focus();
  };

  useEffect(() => {
    const popup = picker.current;
    if (!popup) return;
    if (!open || disabled) {
      popup.hidePopover();
      return;
    }
    setQuery('');
    row.current?.scrollIntoView({ block: 'nearest' });
    const place = () => {
      const box = row.current?.getBoundingClientRect();
      if (box) setPlacement(placeMenu(box, { width: 300, height: 340 }));
    };
    place();
    popup.showPopover();
    input.current?.focus({ preventScroll: true });
    window.addEventListener('resize', place);
    window.visualViewport?.addEventListener('resize', place);
    return () => {
      window.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('resize', place);
    };
  }, [open, disabled]);

  return (
    <div className="cms-note-tags" ref={row}>
      {selected.length > 0 && (
        <div className="cms-note-tag-row" role="group" aria-label="筆記標籤">
          {selected.map((tag) => (
            <span className="cms-note-tag" key={tag}>
              <button
                type="button"
                disabled={disabled}
                onClick={onOpen}
                aria-label={`編輯標籤 ${tag}`}
              >
                {tag}
              </button>
              <button
                type="button"
                disabled={disabled}
                aria-label={`移除標籤 ${tag}`}
                onClick={() =>
                  onChange(selected.filter((value) => value !== tag))
                }
              >
                <X size={12} aria-hidden="true" />
              </button>
            </span>
          ))}
          <button
            className="cms-note-tag-add"
            type="button"
            disabled={disabled}
            aria-label="新增標籤"
            onClick={onOpen}
          >
            <Plus size={14} aria-hidden="true" />
          </button>
        </div>
      )}
      <div
        ref={picker}
        popover="auto"
        role="dialog"
        aria-label="頁面標籤"
        className="cms-tag-picker"
        style={placement ? menuStyle(placement) : undefined}
        onToggle={(event) => {
          if (event.newState === 'closed') onClose();
        }}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            add(term || matches[0] || '');
          }}
        >
          <input
            ref={input}
            aria-label="搜尋或新增標籤"
            placeholder="搜尋或新增標籤…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing && event.key === 'Enter')
                event.preventDefault();
            }}
          />
          <button
            type="button"
            aria-label="關閉標籤選單"
            onClick={() => picker.current?.hidePopover()}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </form>
        <section className="cms-tag-ai" aria-label="AI 標籤建議">
          <div className="cms-tag-ai-actions">
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => void suggest()}
            >
              <Sparkles size={14} aria-hidden="true" />
              {busy ? '建議中…' : 'AI 建議標籤'}
            </button>
            {busy && (
              <button
                type="button"
                onClick={() => {
                  cancel();
                  setMessage('已取消');
                }}
              >
                取消建議
              </button>
            )}
          </div>
          {busy && <small role="status">正在分析目前筆記…</small>}
          {message && <small role="status">{message}</small>}
          {proposals
            .filter((item) => !selected.includes(item.tag))
            .map((item) => (
              <div className="cms-tag-ai-proposal" key={item.tag}>
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={`採用標籤 ${item.tag}`}
                  onClick={() => accept(item.tag)}
                >
                  <Plus size={12} aria-hidden="true" />
                  {item.tag}
                  <small>{item.existing ? '既有' : '新增'}</small>
                </button>
                <button
                  type="button"
                  aria-label={`略過標籤 ${item.tag}`}
                  onClick={() =>
                    setProposals((items) =>
                      items.filter((value) => value.tag !== item.tag)
                    )
                  }
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </div>
            ))}
        </section>
        {selected.length > 0 && (
          <div
            className="cms-tag-picker-selected"
            role="group"
            aria-label="已加入的標籤"
          >
            {selected.map((tag) => (
              <button
                type="button"
                key={tag}
                disabled={disabled}
                aria-label={`移除標籤 ${tag}`}
                onClick={() =>
                  onChange(selected.filter((value) => value !== tag))
                }
              >
                {tag}
                <X size={12} aria-hidden="true" />
              </button>
            ))}
          </div>
        )}
        <div className="cms-tag-options">
          {term && !selected.includes(term) && (
            <button type="button" onClick={() => add(term)}>
              <Plus size={14} aria-hidden="true" />
              新增「{term}」
            </button>
          )}
          {matches
            .filter((tag) => tag !== term)
            .map((tag) => (
              <button type="button" key={tag} onClick={() => add(tag)}>
                {tag}
              </button>
            ))}
          {!term && matches.length === 0 && (
            <small>輸入標籤，按 Enter 新增</small>
          )}
          {term && selected.includes(term) && <small>已加入此標籤</small>}
        </div>
      </div>
    </div>
  );
}
