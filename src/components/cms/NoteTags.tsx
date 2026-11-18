import { Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { menuStyle, placeMenu } from './menu-placement';

type Props = {
  tags: string[];
  suggestions: string[];
  disabled: boolean;
  open: boolean;
  onClose: () => void;
  onOpen: () => void;
  onChange: (tags: string[]) => void;
};

export function NoteTags({
  tags,
  suggestions,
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
    const box = row.current?.getBoundingClientRect();
    if (box) setPlacement(placeMenu(box, { width: 300, height: 340 }));
    popup.showPopover();
    input.current?.focus({ preventScroll: true });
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
