import { Pencil, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ask } from './ask';
import type { Shared } from './finance-types';
import { message } from './use-finance';

type Tag = { tag: string; uses: number; last: string };

/** Tags with how often they are used; rename, merge or remove. */
export function TagsSection({
  call,
  version,
  onSaved,
  onError,
}: Pick<Shared, 'call' | 'version' | 'onSaved' | 'onError'>) {
  const [tags, setTags] = useState<Tag[]>([]);
  const [editing, setEditing] = useState('');
  const [name, setName] = useState('');
  const [local, setLocal] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: version and local mean reload
  useEffect(() => {
    call<{ tags: Tag[] }>('/tags')
      .then((data) => setTags(data.tags))
      .catch((reason) => onError(message(reason)));
  }, [call, version, local]);
  const change = async (from: string, to: string) => {
    const merging = Boolean(to) && tags.some((item) => item.tag === to);
    const question = !to
      ? `從所有交易與排程移除標籤「${from}」？`
      : merging
        ? `把「${from}」合併到「${to}」？所有交易與排程都會改用「${to}」。`
        : '';
    if (question && !(await ask(question, merging ? '合併' : '移除', !merging)))
      return;
    try {
      const result = await call<{ updated: number }>('/tags/rename', {
        from,
        to,
      });
      setEditing('');
      setLocal((n) => n + 1);
      onSaved(
        !to
          ? `已移除標籤「${from}」（${result.updated} 筆）`
          : merging
            ? `已將「${from}」合併到「${to}」（${result.updated} 筆）`
            : `已將「${from}」改名為「${to}」（${result.updated} 筆）`
      );
    } catch (reason) {
      onError(message(reason));
    }
  };
  const save = (from: string) => {
    const to = name.trim().replace(/,/g, '');
    if (!to || to === from) return setEditing('');
    void change(from, to);
  };
  return (
    <section className="fin-payees-section" aria-label="標籤">
      <h2>標籤</h2>
      <p className="fin-muted">
        改名或移除會套用到所有交易與排程；改成已有的標籤就會合併兩者。
      </p>
      {tags.length > 0 ? (
        <>
          <ul className="fin-account-rows" aria-label="標籤列表">
            {tags.map((item) =>
              editing === item.tag ? (
                <li key={item.tag} className="fin-account-edit">
                  <input
                    aria-label={`「${item.tag}」的新名稱`}
                    list="fin-tag-names"
                    value={name}
                    // biome-ignore lint/a11y/noAutofocus: opened by the rename button
                    autoFocus
                    onChange={(event) => setName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') save(item.tag);
                      if (event.key === 'Escape') setEditing('');
                    }}
                  />
                  <button
                    type="button"
                    className="fin-primary"
                    onClick={() => save(item.tag)}
                  >
                    {tags.some(
                      (other) =>
                        other.tag === name.trim() && other.tag !== item.tag
                    )
                      ? '合併'
                      : '儲存'}
                  </button>
                  <button type="button" onClick={() => setEditing('')}>
                    取消
                  </button>
                </li>
              ) : (
                <li key={item.tag}>
                  <span className="fin-account-main">
                    <span>
                      <strong>#{item.tag}</strong>
                      <small>
                        {item.uses} 筆 · 最近 {item.last}
                      </small>
                    </span>
                  </span>
                  <button
                    type="button"
                    aria-label={`重新命名標籤 ${item.tag}`}
                    onClick={() => {
                      setEditing(item.tag);
                      setName(item.tag);
                    }}
                  >
                    <Pencil size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`移除標籤 ${item.tag}`}
                    onClick={() => void change(item.tag, '')}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </li>
              )
            )}
          </ul>
          <datalist id="fin-tag-names">
            {tags.map((item) => (
              <option key={item.tag} value={item.tag} />
            ))}
          </datalist>
        </>
      ) : (
        <p className="fin-empty">記帳時加上的標籤會列在這裡。</p>
      )}
    </section>
  );
}
