import { useMemo, useRef, useState } from 'react';

export type ModelOption = { id: string; ownedBy: string };
const SHOWN = 80;

/**
 * Searchable list of the provider's models. Picking fills the model field;
 * typing an ID by hand still works for providers that hide some models.
 */
export function ModelPicker({
  value,
  models,
  loading,
  error,
  onPick,
  onReload,
}: {
  value: string;
  models: ModelOption[] | null;
  loading: boolean;
  error: string;
  onPick: (id: string) => void;
  onReload: () => void;
}) {
  const [query, setQuery] = useState('');
  const list = useRef<HTMLUListElement>(null);
  const matches = useMemo(() => {
    if (!models) return [];
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const found = models.filter((model) => {
      const text = `${model.id} ${model.ownedBy}`.toLowerCase();
      return words.every((word) => text.includes(word));
    });
    // Without a search, the smart-routing combos come first.
    if (!words.length)
      found.sort(
        (a, b) =>
          Number(b.id.startsWith('auto')) - Number(a.id.startsWith('auto'))
      );
    return found;
  }, [models, query]);
  const selected = models?.some((model) => model.id === value);
  return (
    <div className="notes-model-picker">
      <div className="notes-model-picker-bar">
        <input
          type="search"
          aria-label="搜尋模型"
          placeholder={
            models
              ? `搜尋 ${models.length} 個模型，例如 claude、qwen 或 auto/`
              : '列出模型後可在此搜尋'
          }
          value={query}
          disabled={!models}
          onChange={(event) => {
            setQuery(event.target.value);
            list.current?.scrollTo({ top: 0 });
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              if (matches[0]) onPick(matches[0].id);
            }
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              list.current?.querySelector<HTMLButtonElement>('button')?.focus();
            }
          }}
        />
        <button type="button" disabled={loading} onClick={onReload}>
          {loading ? '讀取中…' : models ? '重新整理' : '列出模型'}
        </button>
      </div>
      {error ? (
        <small role="alert" className="cms-error">
          {error}
        </small>
      ) : models ? (
        <small>
          {matches.length > SHOWN
            ? `符合 ${matches.length} 個，顯示前 ${SHOWN} 個；輸入更多字縮小範圍。`
            : `符合 ${matches.length} 個。`}
          {value && !selected && ' 目前的模型名稱不在清單中。'}
        </small>
      ) : null}
      {models && matches.length > 0 && (
        <ul ref={list} aria-label="可用模型">
          {matches.slice(0, SHOWN).map((model) => (
            <li key={model.id}>
              <button
                type="button"
                aria-pressed={model.id === value}
                onClick={() => onPick(model.id)}
                onKeyDown={(event) => {
                  const item = event.currentTarget.parentElement;
                  if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    item?.nextElementSibling
                      ?.querySelector<HTMLButtonElement>('button')
                      ?.focus();
                  }
                  if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    item?.previousElementSibling
                      ?.querySelector<HTMLButtonElement>('button')
                      ?.focus();
                  }
                }}
              >
                <span>{model.id}</span>
                {model.ownedBy && <small>{model.ownedBy}</small>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
