import { X } from 'lucide-react';
import { useState } from 'react';
import {
  amountText,
  cleanAmount,
  dayText,
  type Entry,
} from '../finance-app-model';
import type { Overview } from './finance-types';
import { FREQUENCIES, type Schedule } from './schedules';

export function ScheduleEditor({
  schedule,
  overview,
  onClose,
  onSave,
}: {
  schedule: Schedule | null;
  overview: Overview;
  onClose: () => void;
  onSave: (payload: Record<string, unknown>) => Promise<void>;
}) {
  const open = overview.accounts.filter((item) => !item.archived);
  const [form, setForm] = useState({
    kind: schedule?.kind ?? ('expense' as Entry['kind']),
    payee: schedule?.payee ?? '',
    category: schedule?.category ?? '',
    accountId: schedule?.accountId ?? open[0]?.id ?? '',
    toAccountId: schedule?.toAccountId ?? '',
    amount: schedule ? amountText(schedule.amount, schedule.currency) : '',
    frequency: schedule?.frequency ?? ('month' as Schedule['frequency']),
    interval: String(schedule?.interval ?? 1),
    startDate: schedule?.startDate ?? dayText(new Date()),
    endDate: schedule?.endDate ?? '',
    autoPost: Boolean(schedule?.autoPost),
    memo: schedule?.memo ?? '',
  });
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const currency =
    overview.accounts.find((item) => item.id === form.accountId)?.currency ??
    'TWD';
  return (
    <div className="fin-dialog-backdrop">
      <form
        className="fin-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={schedule ? '編輯排程' : '新增排程'}
        onSubmit={(event) => {
          event.preventDefault();
          void onSave({
            ...form,
            amount: cleanAmount(form.amount, currency),
            interval: Number(form.interval),
            toAccountId: form.kind === 'transfer' ? form.toAccountId : null,
            category: form.kind === 'transfer' ? '' : form.category,
          });
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
        }}
      >
        <header>
          <h2>{schedule ? '編輯排程' : '新增帳單／排程'}</h2>
          <button type="button" aria-label="關閉" onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        <div className="fin-dialog-grid">
          <label>
            類型
            <select
              value={form.kind}
              onChange={(event) =>
                set({ kind: event.target.value as Entry['kind'] })
              }
            >
              <option value="expense">支出</option>
              <option value="income">收入</option>
              <option value="transfer">轉帳</option>
            </select>
          </label>
          <label>
            對象
            <input
              value={form.payee}
              onChange={(event) => set({ payee: event.target.value })}
              placeholder="房東、Netflix、公司…"
            />
          </label>
          <label>
            金額（{currency}）
            <input
              inputMode="decimal"
              value={form.amount}
              onChange={(event) => set({ amount: event.target.value })}
            />
          </label>
          {form.kind !== 'transfer' && (
            <label>
              分類
              <input
                list={`fin-categories-${form.kind}`}
                value={form.category}
                onChange={(event) => set({ category: event.target.value })}
              />
            </label>
          )}
          <label>
            {form.kind === 'transfer' ? '轉出帳戶' : '帳戶'}
            <select
              value={form.accountId}
              onChange={(event) => set({ accountId: event.target.value })}
            >
              {open.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          {form.kind === 'transfer' && (
            <label>
              轉入帳戶
              <select
                value={form.toAccountId}
                onChange={(event) => set({ toAccountId: event.target.value })}
              >
                <option value="">選擇…</option>
                {open
                  .filter(
                    (item) =>
                      item.id !== form.accountId && item.currency === currency
                  )
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <label>
            每
            <span className="fin-inline">
              <input
                aria-label="間隔"
                inputMode="numeric"
                value={form.interval}
                onChange={(event) => set({ interval: event.target.value })}
              />
              <select
                aria-label="週期"
                value={form.frequency}
                onChange={(event) =>
                  set({
                    frequency: event.target.value as Schedule['frequency'],
                  })
                }
              >
                {FREQUENCIES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </span>
          </label>
          <label>
            第一期
            <input
              type="date"
              value={form.startDate}
              onChange={(event) => set({ startDate: event.target.value })}
            />
          </label>
          <label>
            結束（可留白）
            <input
              type="date"
              value={form.endDate}
              onChange={(event) => set({ endDate: event.target.value })}
            />
          </label>
          <label className="fin-check fin-wide">
            <input
              type="checkbox"
              checked={form.autoPost}
              onChange={(event) => set({ autoPost: event.target.checked })}
            />
            到期時自動記錄（開啟理財時）
          </label>
          <label className="fin-wide">
            備註
            <input
              value={form.memo}
              onChange={(event) => set({ memo: event.target.value })}
            />
          </label>
        </div>
        <datalist id={`fin-categories-${form.kind}`}>
          {overview.categories
            .filter((item) => item.kind === form.kind)
            .map((item) => (
              <option key={item.id} value={item.path} />
            ))}
        </datalist>
        <footer>
          <span />
          <button type="button" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="fin-primary">
            儲存
          </button>
        </footer>
      </form>
    </div>
  );
}
