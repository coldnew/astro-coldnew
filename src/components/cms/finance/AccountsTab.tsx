import { Pencil, Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { CURRENCY_LIST } from '../../../../scripts/finance/finance-currencies.mjs';
import { uniqueId } from '../browser-utils';
import {
  ACCOUNT_TYPES,
  accountTypeLabel,
  amountText,
  cleanAmount,
  money,
  rowMoney,
} from '../finance-app-model';
import {
  type AccountGroup,
  accountGroups,
  accountWorth,
  groupTotals,
  holdingGain,
  movedOrder,
} from './account-list';
import { ask } from './ask';
import { creditUsage } from './credit';
import type { Account, Shared } from './finance-types';
import { RatesSection } from './RatesSection';
import { ReconcileDialog } from './ReconcileDialog';
import { AccountLogo } from './StockLogo';
import { message } from './use-finance';

export function AccountsTab({
  workspace,
  overview,
  call,
  onSaved,
  onError,
  onShowAccount,
}: Shared & { onShowAccount: (id: string) => void }) {
  // On a phone the form waits behind its row so the accounts come first.
  const [adding, setAdding] = useState(
    () => !overview.accounts.length || !matchMedia('(max-width: 720px)').matches
  );
  const [form, setForm] = useState({
    name: '',
    type: 'bank',
    currency: 'TWD',
    opening: '',
  });
  const [editing, setEditing] = useState<string>('');
  const [draft, setDraft] = useState({
    name: '',
    type: 'bank',
    opening: '',
    creditLimit: '',
    groupName: '',
    logo: '',
  });
  const [reconciling, setReconciling] = useState<Account | null>(null);
  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.name.trim()) return onError('請填寫帳戶名稱');
    const opening = form.opening.trim()
      ? form.opening.trim().startsWith('-')
        ? `-${cleanAmount(form.opening.trim().slice(1), form.currency)}`
        : cleanAmount(form.opening, form.currency)
      : '0';
    if (!opening || opening === '-') return onError('期初餘額格式不正確');
    try {
      await call('/accounts', {
        id: uniqueId(),
        name: form.name.trim(),
        type: form.type,
        currency: form.currency,
        opening,
      });
      setForm({ ...form, name: '', opening: '' });
      onSaved(`已建立帳戶「${form.name.trim()}」`);
    } catch (reason) {
      onError(message(reason));
    }
  };
  const update = async (
    account: Account,
    patch: Record<string, unknown>,
    text: string
  ) => {
    try {
      await call('/accounts/update', { id: account.id, ...patch });
      setEditing('');
      onSaved(text);
    } catch (reason) {
      onError(message(reason));
    }
  };
  const archive = (account: Account) =>
    update(
      account,
      { archived: !account.archived },
      account.archived
        ? `已取消封存「${account.name}」`
        : `已封存「${account.name}」`
    );
  const remove = async (account: Account) => {
    if (
      !(await ask(
        `刪除帳戶「${account.name}」？只有沒有交易的帳戶可以刪除。`,
        '刪除',
        true
      ))
    )
      return;
    try {
      await call('/accounts/delete', { id: account.id });
      setEditing('');
      onSaved(`已刪除帳戶「${account.name}」`);
    } catch (reason) {
      onError(message(reason));
    }
  };
  const groups = accountGroups(overview.accounts);
  // 排序: ▲▼ move an account within its group, or a whole group.
  const [sorting, setSorting] = useState(false);
  const [moving, setMoving] = useState(false);
  const byGroupName = groups[0]?.key.startsWith('group:');
  const move = async (
    target: { group: string; account?: string },
    step: -1 | 1
  ) => {
    const changes = movedOrder(groups, target, step)
      .map((id, sort) => ({ id, sort }))
      .filter(
        ({ id, sort }) =>
          overview.accounts.find((item) => item.id === id)?.sort !== sort
      );
    if (!changes.length || moving) return;
    setMoving(true);
    try {
      for (const change of changes) await call('/accounts/update', change);
      onSaved('已調整帳戶順序');
    } catch (reason) {
      onError(message(reason));
    } finally {
      setMoving(false);
    }
  };
  const sortRow = (account: Account, index: number, group: AccountGroup) => (
    <li key={account.id} className="fin-account-sort">
      <span>{account.name}</span>
      <button
        type="button"
        aria-label={`上移 ${account.name}`}
        disabled={moving || index === 0}
        onClick={() => void move({ group: group.key, account: account.id }, -1)}
      >
        ▲
      </button>
      <button
        type="button"
        aria-label={`下移 ${account.name}`}
        disabled={moving || index === group.accounts.length - 1}
        onClick={() => void move({ group: group.key, account: account.id }, 1)}
      >
        ▼
      </button>
    </li>
  );
  const groupNames = [
    ...new Set(overview.accounts.map((item) => item.groupName ?? '')),
  ].filter(Boolean);
  const archived = overview.accounts.filter((item) => item.archived);
  const row = (account: Account) =>
    editing === account.id ? (
      <li key={account.id} className="fin-account-edit">
        <input
          aria-label="帳戶名稱"
          value={draft.name}
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        />
        <select
          aria-label="帳戶類型"
          value={draft.type}
          onChange={(event) => setDraft({ ...draft, type: event.target.value })}
        >
          {ACCOUNT_TYPES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <input
          aria-label="期初餘額"
          inputMode="decimal"
          value={draft.opening}
          onChange={(event) =>
            setDraft({ ...draft, opening: event.target.value })
          }
        />
        <input
          aria-label="群組"
          placeholder="群組（例如 美股帳戶）"
          list="fin-account-groups"
          maxLength={40}
          value={draft.groupName}
          onChange={(event) =>
            setDraft({ ...draft, groupName: event.target.value })
          }
        />
        <input
          aria-label="標誌"
          placeholder="標誌：銀行網站（esunbank.com）或圖片網址"
          maxLength={300}
          inputMode="url"
          autoCapitalize="off"
          value={draft.logo}
          onChange={(event) => setDraft({ ...draft, logo: event.target.value })}
        />
        {draft.type === 'credit' && (
          <input
            aria-label="信用額度"
            inputMode="decimal"
            placeholder="信用額度"
            value={draft.creditLimit}
            onChange={(event) =>
              setDraft({ ...draft, creditLimit: event.target.value })
            }
          />
        )}
        <button
          type="button"
          className="fin-primary"
          onClick={() => {
            const { creditLimit, ...rest } = draft;
            const limit = cleanAmount(
              creditLimit.trim() || '0',
              account.currency
            );
            if (draft.type === 'credit' && !limit)
              return onError('信用額度格式不正確');
            void update(
              account,
              draft.type === 'credit' ? { ...rest, creditLimit: limit } : rest,
              `已更新「${draft.name}」`
            );
          }}
        >
          儲存
        </button>
        <button type="button" onClick={() => setEditing('')}>
          取消
        </button>
        {/* On a phone the row shows only the pencil; the rest is here. */}
        <span className="fin-account-edit-more">
          <button type="button" onClick={() => setReconciling(account)}>
            對帳
          </button>
          <button type="button" onClick={() => void archive(account)}>
            {account.archived ? '取消封存' : '封存'}
          </button>
          <button
            type="button"
            className="fin-danger"
            onClick={() => void remove(account)}
          >
            刪除
          </button>
        </span>
      </li>
    ) : (
      <li key={account.id}>
        <button
          type="button"
          className="fin-account-main"
          onClick={() => onShowAccount(account.id)}
        >
          <AccountLogo workspace={workspace} account={account} />
          <span>
            <strong>{account.name}</strong>
            <small>
              {accountTypeLabel(account.type)}
              {account.currency === overview.baseCurrency
                ? ''
                : ` · ${account.currency}`}
              {account.uncleared ? ` · ${account.uncleared} 筆未結清` : ''}
            </small>
            <CreditMeter account={account} />
          </span>
          <span className="fin-account-worth">
            <span className={accountWorth(account) < 0 ? 'fin-out' : ''}>
              {rowMoney(
                accountWorth(account),
                account.currency,
                overview.baseCurrency
              )}
            </span>
            <GainBadge account={account} />
          </span>
        </button>
        <button
          type="button"
          className="fin-account-action"
          onClick={() => setReconciling(account)}
        >
          對帳
        </button>
        <button
          type="button"
          className="fin-account-edit-button"
          aria-label={`編輯帳戶 ${account.name}`}
          onClick={() => {
            setEditing(account.id);
            setDraft({
              name: account.name,
              type: account.type,
              opening: amountText(account.opening, account.currency),
              groupName: account.groupName ?? '',
              logo: account.logo ?? '',
              creditLimit: account.creditLimit
                ? amountText(account.creditLimit, account.currency)
                : '',
            });
          }}
        >
          <Pencil size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="fin-account-action"
          onClick={() => void archive(account)}
        >
          {account.archived ? '取消封存' : '封存'}
        </button>
        <button
          type="button"
          aria-label={`刪除帳戶 ${account.name}`}
          className="fin-danger fin-account-action"
          onClick={() => void remove(account)}
        >
          <Trash2 size={14} aria-hidden="true" />
        </button>
      </li>
    );
  return (
    <div className="fin-accounts">
      {groups.some((group) => group.accounts.length > 1) ||
      (byGroupName && groups.length > 2) ? (
        <button
          type="button"
          className="fin-sort-toggle"
          aria-pressed={sorting}
          onClick={() => setSorting(!sorting)}
        >
          {sorting ? '完成排序' : '排序'}
        </button>
      ) : null}
      <details
        className="fin-new-account"
        open={adding}
        onToggle={(event) => setAdding(event.currentTarget.open)}
      >
        <summary>
          <Plus size={15} aria-hidden="true" /> 新增帳戶
        </summary>
        <form className="fin-quick" aria-label="新增帳戶" onSubmit={create}>
          <input
            aria-label="新帳戶名稱"
            placeholder="帳戶名稱（例如：玉山信用卡）"
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />
          <select
            aria-label="新帳戶類型"
            value={form.type}
            onChange={(event) => setForm({ ...form, type: event.target.value })}
          >
            {ACCOUNT_TYPES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="幣別"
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
            aria-label="新帳戶期初餘額"
            inputMode="decimal"
            placeholder="期初餘額（信用卡欠款為負數）"
            value={form.opening}
            onChange={(event) =>
              setForm({ ...form, opening: event.target.value })
            }
          />
          <button type="submit" className="fin-primary">
            <Plus size={15} aria-hidden="true" /> 新增帳戶
          </button>
        </form>
      </details>
      <datalist id="fin-account-groups">
        {groupNames.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      {groups.map((group) => (
        <details
          key={group.key}
          className="fin-account-group"
          aria-label={group.label}
          open
        >
          <summary>
            <h2>{group.label}</h2>
            {sorting && byGroupName && group.key !== 'group:' && (
              <span className="fin-group-sort">
                {([-1, 1] as const).map((step) => (
                  <button
                    key={step}
                    type="button"
                    aria-label={`${step < 0 ? '上移' : '下移'}群組 ${group.label}`}
                    disabled={moving}
                    onClick={(event) => {
                      // Inside <summary>: move, don't fold the group.
                      event.preventDefault();
                      void move({ group: group.key }, step);
                    }}
                  >
                    {step < 0 ? '▲' : '▼'}
                  </button>
                ))}
              </span>
            )}
            <small>
              {Object.entries(groupTotals(group.accounts))
                .map(([currency, total]) =>
                  rowMoney(total, currency, overview.baseCurrency)
                )
                .join(' · ')}
            </small>
          </summary>
          <ul className="fin-account-rows">
            {group.accounts.map((account, index) =>
              sorting ? sortRow(account, index, group) : row(account)
            )}
          </ul>
        </details>
      ))}
      {reconciling && (
        <ReconcileDialog
          account={reconciling}
          call={call}
          onClose={() => setReconciling(null)}
          onDone={(text) => {
            setReconciling(null);
            onSaved(text);
          }}
          onError={onError}
        />
      )}
      <RatesSection
        overview={overview}
        call={call}
        onSaved={onSaved}
        onError={onError}
      />
      {archived.length > 0 && (
        <details className="fin-archived">
          <summary>已封存（{archived.length}）</summary>
          <ul className="fin-account-rows">{archived.map(row)}</ul>
        </details>
      )}
    </div>
  );
}

/** Available credit and a usage bar for a card with a limit. */
/** Gain on an investment account's holdings, green up and red down. */
function GainBadge({ account }: { account: Account }) {
  const gain = holdingGain(account);
  if (gain === null) return null;
  const up = gain >= 0;
  return (
    <span className={`fin-gain ${up ? 'fin-gain-up' : 'fin-gain-down'}`}>
      <span className="fin-visually-hidden">持股{up ? '獲利' : '虧損'} </span>
      {Math.abs(gain * 100).toFixed(2)}%{' '}
      <span aria-hidden="true">{up ? '▲' : '▼'}</span>
    </span>
  );
}

export function CreditMeter({ account }: { account: Account }) {
  const usage = creditUsage(account);
  if (!usage) return null;
  const high = usage.percent >= 80;
  return (
    <span className="fin-credit">
      <small className={usage.available < 0 ? 'fin-out' : ''}>
        可用 {money(usage.available, account.currency)} / 額度{' '}
        {money(usage.limit, account.currency)} · 已用 {usage.percent}%
      </small>
      <span
        className={`fin-credit-track${high ? ' high' : ''}`}
        role="meter"
        aria-label={`${account.name} 信用額度使用率`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(usage.percent, 100)}
        aria-valuetext={`已用 ${usage.percent}%`}
      >
        <span style={{ width: `${Math.min(usage.percent, 100)}%` }} />
      </span>
    </span>
  );
}
