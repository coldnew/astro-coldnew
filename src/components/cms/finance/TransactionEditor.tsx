import { Plus, Trash2, X } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import {
  amountText,
  cleanAmount,
  type Entry,
  STATUS_LABELS,
} from '../finance-app-model';
import { postFile } from '../upload-file';
import type { Overview } from './finance-types';
import { receiptFile } from './receipt-photo';
import { message, type useFinance } from './use-finance';

/** Every field of one transaction, including splits, deletion and status. */
export function TransactionEditor({
  entry,
  workspace,
  overview,
  call,
  onClose,
  onSaved,
  onError,
}: {
  entry: Entry;
  workspace: string;
  overview: Overview;
  call: ReturnType<typeof useFinance>;
  onClose: () => void;
  onSaved: (status: string) => void;
  onError: (error: string) => void;
}) {
  const [form, setForm] = useState({
    kind: entry.kind,
    date: entry.date,
    payee: entry.payee,
    category: entry.category,
    memo: entry.memo,
    tags: entry.tags,
    status: entry.status,
    accountId: entry.accountId,
    toAccountId: entry.toAccountId ?? '',
    amount: amountText(entry.amount, entry.currency),
    toAmount:
      entry.toCurrency && entry.toAmount != null
        ? amountText(entry.toAmount, entry.toCurrency)
        : '',
  });
  const [splits, setSplits] = useState(
    entry.splits.map((split) => ({
      category: split.category,
      amount: amountText(split.amount, entry.currency),
      memo: split.memo,
    }))
  );
  const [busy, setBusy] = useState(false);
  const account = overview.accounts.find((item) => item.id === form.accountId);
  const currency = account?.currency ?? entry.currency;
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const splitTotal = splits.reduce(
    (sum, split) => sum + Number(cleanAmount(split.amount, currency) || 0),
    0
  );
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const amount = cleanAmount(form.amount, currency);
    if (!amount) return onError('金額格式不正確');
    setBusy(true);
    try {
      const linked = pageTitle.trim()
        ? pages.find((page) => page.title === pageTitle.trim())
        : null;
      if (pageTitle.trim() && !linked) {
        setBusy(false);
        return onError(`找不到標題為「${pageTitle.trim()}」的筆記`);
      }
      const { queued } = await call<{ queued?: boolean }>(
        '/transactions/update',
        {
          id: entry.id,
          revision: entry.revision,
          ...form,
          pageId: linked?.id ?? '',
          amount,
          toAccountId: form.kind === 'transfer' ? form.toAccountId : null,
          toAmount: (() => {
            const target = overview.accounts.find(
              (item) => item.id === form.toAccountId
            );
            return form.kind === 'transfer' &&
              target &&
              target.currency !== currency
              ? cleanAmount(form.toAmount, target.currency)
              : undefined;
          })(),
          category:
            form.kind === 'transfer' || splits.length ? '' : form.category,
          splits:
            form.kind === 'transfer'
              ? []
              : splits.map((split) => ({
                  ...split,
                  amount: cleanAmount(split.amount, currency),
                })),
        }
      );
      onSaved(queued ? '離線：已暫存修改，連線後送出' : '已儲存交易');
    } catch (reason) {
      onError(message(reason));
    } finally {
      setBusy(false);
    }
  };
  // Notes this transaction can be linked to, by title.
  const [pages, setPages] = useState<{ id: string; title: string }[]>([]);
  const [pageTitle, setPageTitle] = useState(entry.pageTitle ?? '');
  const [receipts, setReceipts] = useState(entry.receipts ?? []);
  useEffect(() => {
    fetch('/api/workspace/pages?markdown=0', { cache: 'no-store' })
      .then((response) => response.json())
      .then((data) =>
        setPages(
          (data.posts ?? [])
            .filter(
              (page: { workspaceId: string; deletedAt?: string }) =>
                page.workspaceId === workspace && !page.deletedAt
            )
            .map((page: { id: string; title: string }) => ({
              id: page.id,
              title: page.title,
            }))
        )
      )
      .catch(() => {});
  }, [workspace]);
  const uploadReceipt = async (original: File) => {
    // Photos are stored shrunk (receipt-photo.ts), not as originals.
    const file = await receiptFile(original);
    const response = await postFile(
      `/api/workspace/finance/receipts/upload?${new URLSearchParams({ workspace, transactionId: entry.id, name: file.name })}`,
      file
    );
    const data = await response.json();
    if (!response.ok) return onError(data.error || '收據上傳失敗');
    setReceipts(data.entry.receipts);
  };
  const remove = async () => {
    try {
      const { queued } = await call<{ queued?: boolean }>(
        '/transaction-state',
        { id: entry.id, revision: entry.revision, deleted: true }
      );
      onSaved(
        queued
          ? '離線：已暫存刪除，連線後送出'
          : '已刪除交易，可勾選「包含已刪除」還原'
      );
    } catch (reason) {
      onError(message(reason));
    }
  };
  return (
    <div className="fin-dialog-backdrop">
      <form
        className="fin-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="編輯交易"
        onSubmit={save}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
        }}
      >
        <header>
          <h2>編輯交易</h2>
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
            日期
            <input
              type="date"
              value={form.date}
              onChange={(event) => set({ date: event.target.value })}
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
          <label>
            {form.kind === 'transfer' ? '轉出帳戶' : '帳戶'}
            <select
              value={form.accountId}
              onChange={(event) => set({ accountId: event.target.value })}
            >
              {overview.accounts.map((item) => (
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
                {overview.accounts
                  .filter((item) => item.id !== form.accountId)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                      {item.currency !== currency ? `（${item.currency}）` : ''}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {form.kind === 'transfer' &&
            overview.accounts.find((item) => item.id === form.toAccountId)
              ?.currency !== currency &&
            form.toAccountId && (
              <label>
                轉入金額（
                {
                  overview.accounts.find((item) => item.id === form.toAccountId)
                    ?.currency
                }
                ）
                <input
                  inputMode="decimal"
                  value={form.toAmount}
                  onChange={(event) => set({ toAmount: event.target.value })}
                />
              </label>
            )}
          <label>
            對象
            <input
              list="fin-payees-edit"
              value={form.payee}
              onChange={(event) => set({ payee: event.target.value })}
            />
          </label>
          {form.kind !== 'transfer' && !splits.length && (
            <label>
              分類
              <input
                list="fin-categories-edit"
                value={form.category}
                onChange={(event) => set({ category: event.target.value })}
              />
            </label>
          )}
          <label>
            狀態
            <select
              value={form.status}
              onChange={(event) => set({ status: event.target.value })}
            >
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            標籤
            <input
              value={form.tags}
              onChange={(event) => set({ tags: event.target.value })}
            />
          </label>
          <label className="fin-wide">
            備註
            <input
              value={form.memo}
              onChange={(event) => set({ memo: event.target.value })}
            />
          </label>
        </div>
        <div className="fin-dialog-grid">
          <label className="fin-wide">
            關聯筆記
            <input
              list="fin-pages"
              placeholder="輸入筆記標題（留白＝不關聯）"
              value={pageTitle}
              onChange={(event) => setPageTitle(event.target.value)}
            />
          </label>
        </div>
        <datalist id="fin-pages">
          {pages.map((page) => (
            <option key={page.id} value={page.title} />
          ))}
        </datalist>
        <fieldset className="fin-receipts">
          <legend>收據</legend>
          {receipts.length > 0 && (
            <ul>
              {receipts.map((receipt) => (
                <li key={receipt.file}>
                  <a
                    href={`/api/workspace/finance/receipt?${new URLSearchParams({ workspace, file: receipt.file })}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {receipt.name}
                  </a>
                  <button
                    type="button"
                    aria-label={`移除收據 ${receipt.name}`}
                    onClick={async () => {
                      try {
                        await call('/receipts/delete', {
                          transactionId: entry.id,
                          file: receipt.file,
                        });
                        setReceipts(
                          receipts.filter((item) => item.file !== receipt.file)
                        );
                      } catch (reason) {
                        onError(message(reason));
                      }
                    }}
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
            aria-label="上傳收據"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void uploadReceipt(file);
            }}
          />
        </fieldset>
        {form.kind !== 'transfer' && (
          <fieldset className="fin-splits">
            <legend>分割到多個分類</legend>
            {splits.map((split, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: lines are edited in place
              <div key={index} className="fin-split">
                <input
                  aria-label={`分割 ${index + 1} 分類`}
                  list="fin-categories-edit"
                  value={split.category}
                  onChange={(event) =>
                    setSplits(
                      splits.map((item, i) =>
                        i === index
                          ? { ...item, category: event.target.value }
                          : item
                      )
                    )
                  }
                />
                <input
                  aria-label={`分割 ${index + 1} 金額`}
                  inputMode="decimal"
                  value={split.amount}
                  onChange={(event) =>
                    setSplits(
                      splits.map((item, i) =>
                        i === index
                          ? { ...item, amount: event.target.value }
                          : item
                      )
                    )
                  }
                />
                <input
                  aria-label={`分割 ${index + 1} 備註`}
                  placeholder="備註"
                  value={split.memo}
                  onChange={(event) =>
                    setSplits(
                      splits.map((item, i) =>
                        i === index
                          ? { ...item, memo: event.target.value }
                          : item
                      )
                    )
                  }
                />
                <button
                  type="button"
                  aria-label={`移除分割 ${index + 1}`}
                  onClick={() =>
                    setSplits(splits.filter((_, i) => i !== index))
                  }
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            ))}
            <div className="fin-split-actions">
              <button
                type="button"
                onClick={() =>
                  setSplits(
                    splits.length
                      ? [...splits, { category: '', amount: '', memo: '' }]
                      : [
                          {
                            category: form.category,
                            amount: form.amount,
                            memo: '',
                          },
                          { category: '', amount: '', memo: '' },
                        ]
                  )
                }
              >
                <Plus size={14} aria-hidden="true" />{' '}
                {splits.length ? '新增一行' : '分割'}
              </button>
              {splits.length > 0 && (
                <small
                  className={
                    Math.abs(
                      splitTotal -
                        Number(cleanAmount(form.amount, currency) || 0)
                    ) > 1e-9
                      ? 'fin-out'
                      : 'fin-muted'
                  }
                >
                  合計 {splitTotal.toFixed(currency === 'JPY' ? 0 : 2)} ／{' '}
                  {form.amount}
                </small>
              )}
            </div>
          </fieldset>
        )}
        <datalist id="fin-payees-edit">
          {overview.payees.map((item) => (
            <option key={item.payee} value={item.payee} />
          ))}
        </datalist>
        <datalist id="fin-categories-edit">
          {overview.categories
            .filter((item) => item.kind === form.kind)
            .map((item) => (
              <option key={item.id} value={item.path} />
            ))}
        </datalist>
        <footer>
          <button
            type="button"
            className="fin-danger"
            onClick={() => void remove()}
          >
            <Trash2 size={14} aria-hidden="true" /> 刪除
          </button>
          <span />
          <button type="button" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="fin-primary" disabled={busy}>
            儲存
          </button>
        </footer>
      </form>
    </div>
  );
}
