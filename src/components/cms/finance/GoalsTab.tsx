import { Pencil, Trash2 } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { CURRENCY_LIST } from '../../../../scripts/finance/finance-currencies.mjs';
import { uniqueId } from '../browser-utils';
import { amountText, cleanAmount, dayText, money } from '../finance-app-model';
import { ask } from './ask';
import type { Shared } from './finance-types';
import { type Goal, goalStatus } from './goals';
import { message } from './use-finance';

type Draft = {
  name: string;
  target: string;
  targetDate: string;
  accountId: string;
  currency: string;
  saved: string;
};
const EMPTY: Draft = {
  name: '',
  target: '',
  targetDate: '',
  accountId: '',
  currency: 'TWD',
  saved: '',
};

/** Savings goals: target, date, progress and what to save each month. */
export function GoalsTab({
  overview,
  call,
  version,
  onSaved,
  onError,
}: Shared) {
  const [goals, setGoals] = useState<Goal[] | null>(null);
  const [form, setForm] = useState<Draft>(EMPTY);
  const [editing, setEditing] = useState('');
  const [draft, setDraft] = useState<Draft>(EMPTY);
  // biome-ignore lint/correctness/useExhaustiveDependencies: version means reload
  useEffect(() => {
    call<{ goals: Goal[] }>('/goals')
      .then((data) => setGoals(data.goals))
      .catch((reason) => onError(message(reason)));
  }, [call, version]);
  const accounts = overview.accounts.filter((item) => !item.archived);
  const accountOf = (id: string | null) =>
    overview.accounts.find((item) => item.id === id);
  const unitOf = (value: Draft) =>
    accountOf(value.accountId)?.currency ?? value.currency;
  /** Request fields from a draft; amounts checked for the currency. */
  const fields = (value: Draft) => {
    const unit = unitOf(value);
    const target = cleanAmount(value.target, unit);
    if (!value.name.trim()) return onError('請填寫目標名稱');
    if (!target || Number(target) <= 0) return onError('目標金額格式不正確');
    const saved = value.accountId ? '0' : cleanAmount(value.saved || '0', unit);
    if (!saved) return onError('已存金額格式不正確');
    return {
      name: value.name.trim(),
      target,
      targetDate: value.targetDate,
      accountId: value.accountId || null,
      saved,
    };
  };
  const create = async (event: FormEvent) => {
    event.preventDefault();
    const payload = fields(form);
    if (!payload) return;
    try {
      await call('/goals', {
        id: uniqueId(),
        currency: unitOf(form),
        ...payload,
      });
      setForm({ ...EMPTY, currency: form.currency });
      onSaved(`已建立目標「${payload.name}」`);
    } catch (reason) {
      onError(message(reason));
    }
  };
  const update = async (
    goal: Goal,
    patch: Record<string, unknown>,
    text: string
  ) => {
    try {
      await call('/goals/update', { id: goal.id, ...patch });
      setEditing('');
      onSaved(text);
    } catch (reason) {
      onError(message(reason));
    }
  };
  const today = dayText(new Date());
  const accountSelect = (
    value: Draft,
    set: (next: Draft) => void,
    label: string,
    currency?: string
  ) => (
    <select
      aria-label={label}
      value={value.accountId}
      onChange={(event) => set({ ...value, accountId: event.target.value })}
    >
      <option value="">不連結帳戶（手動填寫已存金額）</option>
      {accounts
        .filter((item) => !currency || item.currency === currency)
        .map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}（{item.currency}）
          </option>
        ))}
    </select>
  );
  const row = (goal: Goal) => {
    if (editing === goal.id)
      return (
        <li key={goal.id} className="fin-account-edit">
          <input
            aria-label="目標名稱"
            value={draft.name}
            onChange={(event) =>
              setDraft({ ...draft, name: event.target.value })
            }
          />
          <input
            aria-label="目標金額"
            inputMode="decimal"
            value={draft.target}
            onChange={(event) =>
              setDraft({ ...draft, target: event.target.value })
            }
          />
          <input
            aria-label="目標日期"
            type="date"
            value={draft.targetDate}
            onChange={(event) =>
              setDraft({ ...draft, targetDate: event.target.value })
            }
          />
          {accountSelect(draft, setDraft, '連結帳戶', goal.currency)}
          {!draft.accountId && (
            <input
              aria-label="已存金額"
              inputMode="decimal"
              value={draft.saved}
              onChange={(event) =>
                setDraft({ ...draft, saved: event.target.value })
              }
            />
          )}
          <button
            type="button"
            className="fin-primary"
            onClick={() => {
              const payload = fields(draft);
              if (payload)
                void update(goal, payload, `已更新目標「${payload.name}」`);
            }}
          >
            儲存
          </button>
          <button type="button" onClick={() => setEditing('')}>
            取消
          </button>
        </li>
      );
    const status = goalStatus(goal, today);
    const linked = accountOf(goal.accountId);
    return (
      <li key={goal.id} className="fin-goal">
        <div className="fin-goal-main">
          <span>
            <strong>{goal.name}</strong>
            <small>
              {linked ? `存在「${linked.name}」` : '手動記錄'}
              {goal.targetDate ? ` · 目標日 ${goal.targetDate}` : ''}
            </small>
          </span>
          <span>
            {money(goal.progress, goal.currency)} /{' '}
            {money(goal.target, goal.currency)}
          </span>
        </div>
        <span
          className={`fin-credit-track fin-goal-track${status.done ? ' done' : ''}`}
          role="progressbar"
          aria-label={`${goal.name} 進度`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={status.percent}
        >
          <span style={{ width: `${status.percent}%` }} />
        </span>
        <small className={status.late ? 'fin-out' : 'fin-muted'}>
          {status.done
            ? '已達成'
            : status.late
              ? `已過目標日，還差 ${money(status.remaining, goal.currency)}`
              : status.monthly !== null
                ? `${status.percent}% · 還差 ${money(status.remaining, goal.currency)} · 每月需存 ${money(status.monthly, goal.currency)}（剩 ${status.monthsLeft} 個月）`
                : `${status.percent}% · 還差 ${money(status.remaining, goal.currency)}`}
        </small>
        <div className="fin-goal-actions">
          <button
            type="button"
            aria-label={`編輯目標 ${goal.name}`}
            onClick={() => {
              setEditing(goal.id);
              setDraft({
                name: goal.name,
                target: amountText(goal.target, goal.currency),
                targetDate: goal.targetDate,
                accountId: goal.accountId ?? '',
                currency: goal.currency,
                saved: goal.accountId
                  ? ''
                  : amountText(goal.saved, goal.currency),
              });
            }}
          >
            <Pencil size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() =>
              void update(
                goal,
                { archived: !goal.archived },
                goal.archived
                  ? `已取消封存「${goal.name}」`
                  : `已封存「${goal.name}」`
              )
            }
          >
            {goal.archived ? '取消封存' : '封存'}
          </button>
          <button
            type="button"
            className="fin-danger"
            aria-label={`刪除目標 ${goal.name}`}
            onClick={async () => {
              if (!(await ask(`刪除目標「${goal.name}」？`, '刪除', true)))
                return;
              try {
                await call('/goals/delete', { id: goal.id });
                onSaved(`已刪除目標「${goal.name}」`);
              } catch (reason) {
                onError(message(reason));
              }
            }}
          >
            <Trash2 size={14} aria-hidden="true" />
          </button>
        </div>
      </li>
    );
  };
  const active = goals?.filter((goal) => !goal.archived) ?? [];
  const archived = goals?.filter((goal) => goal.archived) ?? [];
  return (
    <div className="fin-goals">
      <form className="fin-quick" aria-label="新增目標" onSubmit={create}>
        <input
          aria-label="新目標名稱"
          placeholder="目標（例如：日本旅行）"
          value={form.name}
          onChange={(event) => setForm({ ...form, name: event.target.value })}
        />
        <input
          aria-label="新目標金額"
          inputMode="decimal"
          placeholder="目標金額"
          value={form.target}
          onChange={(event) => setForm({ ...form, target: event.target.value })}
        />
        <input
          aria-label="新目標日期"
          type="date"
          value={form.targetDate}
          onChange={(event) =>
            setForm({ ...form, targetDate: event.target.value })
          }
        />
        {accountSelect(form, setForm, '新目標連結帳戶')}
        {!form.accountId && (
          <>
            <select
              aria-label="新目標幣別"
              value={form.currency}
              onChange={(event) =>
                setForm({ ...form, currency: event.target.value })
              }
            >
              {CURRENCY_LIST.map(([code, , name]) => (
                <option key={code} value={code}>
                  {code} {name}
                </option>
              ))}
            </select>
            <input
              aria-label="新目標已存金額"
              inputMode="decimal"
              placeholder="已存金額"
              value={form.saved}
              onChange={(event) =>
                setForm({ ...form, saved: event.target.value })
              }
            />
          </>
        )}
        <button type="submit" className="fin-primary">
          新增目標
        </button>
      </form>
      {goals && !goals.length && (
        <p className="fin-muted">
          還沒有儲蓄目標。設定金額與日期，連結儲蓄帳戶後進度會隨餘額自動更新。
        </p>
      )}
      {active.length > 0 && (
        <ul className="fin-goal-list" aria-label="儲蓄目標">
          {active.map(row)}
        </ul>
      )}
      {archived.length > 0 && (
        <details className="fin-archived">
          <summary>已封存（{archived.length}）</summary>
          <ul className="fin-goal-list" aria-label="已封存的目標">
            {archived.map(row)}
          </ul>
        </details>
      )}
    </div>
  );
}
