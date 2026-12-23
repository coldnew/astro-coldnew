import { Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import {
  type BudgetLine,
  type BudgetReport,
  FinanceBudget,
} from '../../FinanceBudget';
import { amountText, cleanAmount, dayText } from '../finance-app-model';
import { ask, askText } from './ask';
import type { Shared } from './finance-types';
import { shiftMonth } from './month';
import { message } from './use-finance';

/** Monthly budgets per category: progress, rollover and month overrides. */
export function BudgetsTab({
  overview,
  call,
  version,
  onSaved,
  onError,
}: Shared) {
  const today = dayText(new Date()).slice(0, 7);
  const [month, setMonth] = useState(today);
  const currencies = [
    ...new Set(overview.accounts.map((item) => item.currency)),
  ];
  const [currency, setCurrency] = useState(currencies[0] ?? 'TWD');
  const [report, setReport] = useState<BudgetReport>();
  const [local, setLocal] = useState(0);
  const [form, setForm] = useState({
    category: '',
    amount: '',
    rollover: false,
    only: false,
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: version and local mean reload
  useEffect(() => {
    let live = true;
    call<BudgetReport>('/budgets', undefined, { month, currency })
      .then((data) => live && setReport(data))
      .catch((reason) => live && onError(message(reason)));
    return () => {
      live = false;
    };
  }, [call, month, currency, version, local]);
  const save = async (payload: Record<string, unknown>, text: string) => {
    try {
      await call('/budgets', { currency, ...payload });
      setLocal((n) => n + 1);
      onSaved(text);
    } catch (reason) {
      onError(message(reason));
    }
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const amount = cleanAmount(form.amount, currency);
    if (!amount) return onError('請輸入預算金額');
    const category =
      form.category.trim() === '全部支出' ? '' : form.category.trim();
    await save(
      {
        category,
        amount,
        rollover: form.rollover,
        ...(form.only ? { month } : { since: month }),
      },
      `已設定「${category || '全部支出'}」的預算`
    );
    setForm({ category: '', amount: '', rollover: false, only: false });
  };
  const edit = async (line: BudgetLine, only: boolean) => {
    const value = await askText(
      only
        ? `「${line.category || '全部支出'}」${month} 這個月的預算`
        : `「${line.category || '全部支出'}」從 ${month} 起每月的預算`,
      amountText(line.amount, currency)
    );
    if (value === null) return;
    const amount = cleanAmount(value, currency);
    if (!amount) return onError('金額格式不正確');
    await save(
      {
        category: line.category,
        amount,
        ...(only ? { month } : { since: month }),
      },
      '已更新預算'
    );
  };
  const remove = async (line: BudgetLine) => {
    const id = line.override ? line.id : line.defaultId;
    if (!id) return;
    if (
      !(await ask(
        line.override
          ? `移除「${line.category || '全部支出'}」${month} 的本月調整？`
          : `刪除「${line.category || '全部支出'}」的每月預算（含過去的金額紀錄）？`,
        line.override ? '移除' : '刪除',
        true
      ))
    )
      return;
    try {
      await call('/budgets/delete', { id });
      setLocal((n) => n + 1);
      onSaved('已刪除預算');
    } catch (reason) {
      onError(message(reason));
    }
  };
  const paths = overview.categories
    .filter((item) => item.kind === 'expense')
    .map((item) => item.path);
  return (
    <div className="fin-budgets">
      <div className="fin-filters">
        <button
          type="button"
          aria-label="上個月"
          onClick={() => setMonth(shiftMonth(month, -1))}
        >
          ‹
        </button>
        <input
          type="month"
          aria-label="預算月份"
          value={month}
          onChange={(event) =>
            event.target.value && setMonth(event.target.value)
          }
        />
        <button
          type="button"
          aria-label="下個月"
          onClick={() => setMonth(shiftMonth(month, 1))}
        >
          ›
        </button>
        {month !== today && (
          <button type="button" onClick={() => setMonth(today)}>
            本月
          </button>
        )}
        {currencies.length > 1 && (
          <select
            aria-label="預算幣別"
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
          >
            {currencies.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        )}
      </div>
      <form className="fin-quick" aria-label="設定預算" onSubmit={submit}>
        <input
          aria-label="預算分類"
          placeholder="分類（或「全部支出」）"
          list="fin-budget-categories"
          value={form.category}
          onChange={(event) =>
            setForm({ ...form, category: event.target.value })
          }
        />
        <input
          aria-label="預算金額"
          inputMode="decimal"
          placeholder={`每月金額（${currency}）`}
          value={form.amount}
          onChange={(event) => setForm({ ...form, amount: event.target.value })}
        />
        <label className="fin-check">
          <input
            type="checkbox"
            checked={form.rollover}
            onChange={(event) =>
              setForm({ ...form, rollover: event.target.checked })
            }
          />
          結轉剩餘
        </label>
        <label className="fin-check">
          <input
            type="checkbox"
            checked={form.only}
            onChange={(event) =>
              setForm({ ...form, only: event.target.checked })
            }
          />
          只限 {month}
        </label>
        <button type="submit" className="fin-primary">
          <Plus size={15} aria-hidden="true" /> 設定預算
        </button>
        <datalist id="fin-budget-categories">
          <option value="全部支出" />
          {paths.map((path) => (
            <option key={path} value={path} />
          ))}
        </datalist>
      </form>
      {report && (
        <FinanceBudget
          report={report}
          actions={(line) => (
            <span className="fin-category-actions">
              <button type="button" onClick={() => void edit(line, false)}>
                調整每月金額
              </button>
              <button type="button" onClick={() => void edit(line, true)}>
                只調整本月
              </button>
              <button
                type="button"
                className="fin-danger"
                aria-label={`刪除預算 ${line.category || '全部支出'}`}
                onClick={() => void remove(line)}
              >
                <Trash2 size={13} aria-hidden="true" />
              </button>
            </span>
          )}
        />
      )}
      {report?.unbudgeted.length ? (
        <div className="fin-category-actions">
          {report.unbudgeted.map((item) => (
            <button
              key={item.category}
              type="button"
              onClick={() =>
                setForm({
                  ...form,
                  category: item.category,
                  amount: amountText(item.spent, currency),
                })
              }
            >
              為「{item.category}」設定預算
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
