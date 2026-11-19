import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Shared } from './finance-types';
import { message } from './use-finance';

/** Keyword → category rules for new payees, imports and old transactions. */
export function RulesSection({
  overview,
  call,
  onSaved,
  onError,
}: Pick<Shared, 'overview' | 'call' | 'onSaved' | 'onError'>) {
  const [form, setForm] = useState({ keyword: '', kind: '', category: '' });
  const run = async <T,>(
    route: string,
    payload: Record<string, unknown>,
    text: (data: T) => string
  ) => {
    try {
      const data = await call<T>(route, payload);
      onSaved(text(data));
      return true;
    } catch (reason) {
      onError(message(reason));
      return false;
    }
  };
  return (
    <section className="fin-rules" aria-label="分類規則">
      <h2>分類規則</h2>
      <p className="fin-muted">
        對象或備註含有關鍵字時自動選分類：記帳時的新對象、CSV
        匯入，以及「套用」到現有的未分類交易。
      </p>
      <form
        className="fin-quick"
        aria-label="新增分類規則"
        onSubmit={async (event) => {
          event.preventDefault();
          if (
            await run(
              '/rules',
              form,
              () => `已新增規則「${form.keyword}」→ ${form.category}`
            )
          )
            setForm({ keyword: '', kind: '', category: '' });
        }}
      >
        <input
          aria-label="關鍵字"
          placeholder="關鍵字（例如：全聯）"
          value={form.keyword}
          onChange={(event) =>
            setForm({ ...form, keyword: event.target.value })
          }
        />
        <select
          aria-label="規則類型"
          value={form.kind}
          onChange={(event) => setForm({ ...form, kind: event.target.value })}
        >
          <option value="">收入與支出</option>
          <option value="expense">只限支出</option>
          <option value="income">只限收入</option>
        </select>
        <input
          aria-label="規則分類"
          placeholder="分類"
          list="fin-rule-categories"
          value={form.category}
          onChange={(event) =>
            setForm({ ...form, category: event.target.value })
          }
        />
        <button type="submit" className="fin-primary">
          <Plus size={15} aria-hidden="true" /> 新增規則
        </button>
        <datalist id="fin-rule-categories">
          {overview.categories.map((item) => (
            <option key={item.id} value={item.path} />
          ))}
        </datalist>
      </form>
      {overview.rules.length > 0 && (
        <>
          <ul className="fin-account-rows">
            {overview.rules.map((rule) => (
              <li key={rule.id}>
                <span className="fin-account-main">
                  <span>
                    <strong>
                      「{rule.keyword}」→ {rule.category}
                    </strong>
                    <small>
                      {rule.kind === 'expense'
                        ? '只限支出'
                        : rule.kind === 'income'
                          ? '只限收入'
                          : '收入與支出'}
                    </small>
                  </span>
                </span>
                <button
                  type="button"
                  className="fin-danger"
                  aria-label={`刪除規則 ${rule.keyword}`}
                  onClick={() =>
                    void run(
                      '/rules/delete',
                      { id: rule.id },
                      () => `已刪除規則「${rule.keyword}」`
                    )
                  }
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() =>
              void run<{ updated: number }>(
                '/rules/apply',
                {},
                (data) => `已依規則分類 ${data.updated} 筆未分類交易`
              )
            }
          >
            套用到未分類的交易
          </button>
        </>
      )}
    </section>
  );
}
