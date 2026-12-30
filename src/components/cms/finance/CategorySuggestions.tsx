import { Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { type Entry, money } from '../finance-app-model';
import { aiRequest } from '../ServerSettings';
import { savedText, wasQueued } from './finance-offline';
import type { Shared } from './finance-types';
import { message } from './use-finance';

/** Uncategorized transactions sharing a payee and memo: one question each. */
type Group = {
  key: string;
  kind: 'income' | 'expense';
  payee: string;
  memo: string;
  entries: Entry[];
};
const BATCH = 30;

/**
 * FIN-AI05 「AI 建議分類」: the finance model suggests a category for each
 * group of uncategorized transactions; nothing changes until 套用.
 */
export function CategorySuggestions({
  overview,
  call,
  version,
  onSaved,
  onError,
}: Pick<Shared, 'overview' | 'call' | 'version' | 'onSaved' | 'onError'>) {
  const [entries, setEntries] = useState<Entry[]>([]);
  // key → chosen category ('' = leave uncategorized).
  const [chosen, setChosen] = useState<Record<string, string>>({});
  // key → where the suggestion came from.
  const [source, setSource] = useState<Record<string, '紀錄' | 'AI'>>({});
  const [asked, setAsked] = useState(false);
  const [progress, setProgress] = useState('');
  const [busy, setBusy] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: version means reload
  useEffect(() => {
    call<{ entries: Entry[] }>('/transactions', undefined, { limit: '5000' })
      .then((data) => setEntries(data.entries))
      .catch(() => {});
  }, [call, version]);
  const groups = [
    ...entries
      .filter(
        (item) =>
          (item.kind === 'income' || item.kind === 'expense') &&
          // Stored as 未分類 when none was chosen (as the rules read it).
          (!item.category || item.category === '未分類') &&
          !item.splits.length &&
          (item.payee || item.memo)
      )
      .reduce((map, item) => {
        const key = `${item.kind}|${item.payee}|${item.memo}`;
        const group = map.get(key) ?? {
          key,
          kind: item.kind as Group['kind'],
          payee: item.payee,
          memo: item.memo,
          entries: [],
        };
        group.entries.push(item);
        return map.set(key, group);
      }, new Map<string, Group>())
      .values(),
  ].sort((a, b) => b.entries.length - a.entries.length);
  if (!groups.length) return null;
  const categories = overview.categories.filter((item) => !item.archived);
  const ask = async () => {
    setBusy(true);
    // Your own history first: a payee's most used category of that kind.
    const found: Record<string, string> = {};
    const from: Record<string, '紀錄' | 'AI'> = {};
    const usage = new Map<string, Map<string, number>>();
    for (const item of entries)
      if (item.payee && item.category && item.category !== '未分類') {
        const key = `${item.kind}|${item.payee}`;
        const counts = usage.get(key) ?? new Map<string, number>();
        counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
        usage.set(key, counts);
      }
    for (const group of groups) {
      const counts = usage.get(`${group.kind}|${group.payee}`);
      if (!counts) continue;
      found[group.key] = [...counts].sort((a, b) => b[1] - a[1])[0][0];
      from[group.key] = '紀錄';
    }
    const unknown = groups.filter((group) => !found[group.key]);
    try {
      for (let start = 0; start < unknown.length; start += BATCH) {
        setProgress(
          `AI 整理中 ${start}/${unknown.length}…（本機模型，每 30 組約 30 秒）`
        );
        const { suggestions } = await aiRequest<{
          suggestions: { key: string; category: string }[];
        }>('ai/finance-categorize', {
          items: unknown
            .slice(start, start + BATCH)
            .map(({ key, kind, payee, memo }) => ({ key, kind, payee, memo })),
          categories: categories.map(({ path, kind }) => ({ path, kind })),
        });
        for (const item of suggestions) {
          found[item.key] = item.category;
          from[item.key] = 'AI';
        }
      }
      setChosen(found);
      setSource(from);
      setAsked(true);
      setProgress('');
    } catch (reason) {
      setProgress('');
      onError(message(reason));
    } finally {
      setBusy(false);
    }
  };
  const apply = async () => {
    setBusy(true);
    let saved = 0;
    let queued = false;
    try {
      for (const group of groups) {
        const category = chosen[group.key];
        if (!category) continue;
        for (const item of group.entries) {
          const result = await call('/transactions/update', {
            id: item.id,
            revision: item.revision,
            category,
          });
          queued ||= wasQueued(result);
          saved++;
        }
      }
      onSaved(savedText(`已替 ${saved} 筆交易設定分類`, queued));
      setAsked(false);
      setChosen({});
    } catch (reason) {
      onError(`${saved ? `已更新 ${saved} 筆；` : ''}${message(reason)}`);
    } finally {
      setBusy(false);
    }
  };
  const count = groups.reduce((sum, group) => sum + group.entries.length, 0);
  const picked = groups
    .filter((group) => chosen[group.key])
    .reduce((sum, group) => sum + group.entries.length, 0);
  return (
    <section className="fin-suggest" aria-labelledby="fin-suggest-title">
      <h2 id="fin-suggest-title">未分類的交易（{count} 筆）</h2>
      <p className="fin-muted">
        AI
        只看到對象與備註（不含金額、日期、帳戶），從你的分類中挑選；確認後才會改動交易。
      </p>
      {!asked && (
        <button type="button" disabled={busy} onClick={() => void ask()}>
          <Sparkles size={15} aria-hidden="true" /> AI 建議分類（
          {groups.length} 組）
        </button>
      )}
      {progress && <p role="status">{progress}</p>}
      {asked && (
        <>
          <ul className="fin-suggest-list" aria-label="分類建議">
            {groups.map((group) => (
              <li key={group.key}>
                <span>
                  <strong>{group.payee || group.memo}</strong>
                  <small>
                    {group.payee && group.memo ? `${group.memo} · ` : ''}
                    {source[group.key] === '紀錄'
                      ? '依過去紀錄 · '
                      : source[group.key] === 'AI'
                        ? 'AI 建議 · '
                        : ''}
                    {group.entries.length} 筆 ·{' '}
                    {money(
                      group.entries.reduce(
                        (sum, item) => sum + Math.abs(item.amount),
                        0
                      ),
                      group.entries[0].currency
                    )}
                  </small>
                </span>
                <select
                  aria-label={`${group.payee || group.memo} 的分類`}
                  value={chosen[group.key] ?? ''}
                  onChange={(event) =>
                    setChosen((map) => ({
                      ...map,
                      [group.key]: event.target.value,
                    }))
                  }
                >
                  <option value="">（不設定）</option>
                  {categories
                    .filter((item) => item.kind === group.kind)
                    .map((item) => (
                      <option key={item.id} value={item.path}>
                        {item.path}
                      </option>
                    ))}
                </select>
              </li>
            ))}
          </ul>
          <div className="fin-suggest-actions">
            <button
              type="button"
              className="fin-primary"
              disabled={busy || !picked}
              onClick={() => void apply()}
            >
              套用（{picked} 筆交易）
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setAsked(false);
                setChosen({});
              }}
            >
              取消
            </button>
          </div>
        </>
      )}
    </section>
  );
}
