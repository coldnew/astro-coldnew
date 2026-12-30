import { ArrowLeftRight, Check, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { reportCsv } from '../../FinanceCharts';
import {
  amountText,
  type Entry,
  entryCategory,
  type GroupBy,
  groupEntries,
  money,
  nextStatus,
  PERIODS,
  type Period,
  periodRange,
  rowMoney,
  STATUS_LABELS,
  signedAmount,
  totals,
} from '../finance-app-model';
import { ask } from './ask';
import { savedText, wasQueued } from './finance-offline';
import type { Shared, TransactionFilter } from './finance-types';
import { ImportDialog } from './ImportDialog';
import { QuickEntrySlot } from './QuickEntry';
import { TransactionEditor } from './TransactionEditor';
import { message } from './use-finance';

export function TransactionsTab(
  props: Shared & {
    accountFilter: string;
    onAccountFilter: (id: string) => void;
    onOpenPage: (path: string) => void;
    /** Filters to open with (a new key remounts the tab). */
    initialFilter?: TransactionFilter;
  }
) {
  const {
    overview,
    call,
    version,
    onSaved,
    onError,
    accountFilter,
    workspace,
    initialFilter: start,
  } = props;
  const [period, setPeriod] = useState<Period>(start ? 'custom' : 'month');
  const [custom, setCustom] = useState({
    from: start?.from ?? '',
    to: start?.to ?? '',
  });
  const [category, setCategory] = useState(start?.category ?? '');
  const [kind, setKind] = useState(start?.kind ?? '');
  const [statusFilter, setStatusFilter] = useState('');
  const [tag, setTag] = useState('');
  const [search, setSearch] = useState(start?.text ?? '');
  const [deleted, setDeleted] = useState(false);
  const [groupBy, setGroupBy] = useState<GroupBy>('date');
  const [showFilters, setShowFilters] = useState(Boolean(start));
  const [entries, setEntries] = useState<Entry[]>([]);
  const [more, setMore] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Phones hide the row checkboxes until 選取 is tapped (a row tap edits).
  const [selecting, setSelecting] = useState(false);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [importing, setImporting] = useState(false);
  const [bulkCategory, setBulkCategory] = useState('');
  const range = period === 'custom' ? custom : periodRange(period);
  const params = useMemo(() => {
    const value: Record<string, string> = { limit: '2000' };
    if (range.from) value.from = range.from;
    if (range.to) value.to = range.to;
    if (accountFilter) value.accountId = accountFilter;
    if (category) value.category = category;
    if (kind) value.kind = kind;
    if (statusFilter) value.status = statusFilter;
    if (tag) value.tag = tag;
    if (search.trim()) value.text = search.trim();
    if (deleted) value.deleted = '1';
    return value;
  }, [
    range.from,
    range.to,
    accountFilter,
    category,
    kind,
    statusFilter,
    tag,
    search,
    deleted,
  ]);
  const key = JSON.stringify(params);
  const [local, setLocal] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: params by content
  useEffect(() => {
    let live = true;
    call<{ entries: Entry[]; more: boolean }>(
      '/transactions',
      undefined,
      params
    )
      .then((data) => {
        if (!live) return;
        setEntries(data.entries);
        setMore(data.more);
        setSelected(new Set());
      })
      .catch((reason) => live && onError(message(reason)));
    return () => {
      live = false;
    };
  }, [call, key, version, local]);
  const refresh = (text: string) => {
    setLocal((n) => n + 1);
    onSaved(text);
  };
  const accountName = (id: string) =>
    overview.accounts.find((item) => item.id === id)?.name ?? '（已刪除）';
  const groups = groupEntries(entries, groupBy, accountName);
  const flows = totals(entries);
  const toggleStatus = async (entry: Entry) => {
    if (entry.status === 'reconciled') return;
    try {
      const result = await call('/transactions/status', {
        ids: [entry.id],
        status: nextStatus(entry.status),
      });
      refresh(
        savedText(
          `已標為${STATUS_LABELS[nextStatus(entry.status)]}`,
          wasQueued(result)
        )
      );
    } catch (reason) {
      onError(message(reason));
    }
  };
  const bulk = async (action: 'cleared' | 'delete' | 'category') => {
    const chosen = entries.filter((entry) => selected.has(entry.id));
    let queued = false;
    const send = async (route: string, payload: Record<string, unknown>) => {
      queued ||= wasQueued(await call(route, payload));
    };
    try {
      if (action === 'cleared')
        await send('/transactions/status', {
          ids: chosen.map((entry) => entry.id),
          status: 'cleared',
        });
      else if (action === 'delete') {
        if (
          !(await ask(
            `刪除選取的 ${chosen.length} 筆交易？之後可勾選「包含已刪除」還原。`,
            '刪除',
            true
          ))
        )
          return;
        for (const entry of chosen)
          await send('/transaction-state', {
            id: entry.id,
            revision: entry.revision,
            deleted: true,
          });
      } else {
        if (!bulkCategory.trim()) return onError('請輸入分類');
        for (const entry of chosen.filter((item) => item.kind !== 'transfer'))
          await send('/transactions/update', {
            id: entry.id,
            revision: entry.revision,
            category: bulkCategory.trim(),
          });
      }
      refresh(
        savedText(
          action === 'delete'
            ? `已刪除 ${chosen.length} 筆`
            : action === 'cleared'
              ? `已將 ${chosen.length} 筆標為已結清`
              : `已將 ${chosen.length} 筆改為「${bulkCategory.trim()}」`,
          queued
        )
      );
    } catch (reason) {
      onError(message(reason));
      setLocal((n) => n + 1);
    }
  };
  const allPaths = overview.categories.map((item) => item.path);
  const activeFilters =
    [accountFilter, category, kind, statusFilter, tag].filter(Boolean).length +
    Number(deleted) +
    Number(groupBy !== 'date');
  const clearFilters = () => {
    props.onAccountFilter('');
    setCategory('');
    setKind('');
    setStatusFilter('');
    setTag('');
    setDeleted(false);
    setGroupBy('date');
  };
  return (
    <div className="fin-transactions">
      <QuickEntrySlot {...props} />
      <div className="fin-filter-controls" role="search" aria-label="篩選交易">
        <div className="fin-filter-primary">
          <select
            aria-label="期間"
            value={period}
            onChange={(event) => setPeriod(event.target.value as Period)}
          >
            {PERIODS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {period === 'custom' && (
            <>
              <input
                type="date"
                aria-label="開始日期"
                value={custom.from}
                onChange={(event) =>
                  setCustom({ ...custom, from: event.target.value })
                }
              />
              <input
                type="date"
                aria-label="結束日期"
                value={custom.to}
                onChange={(event) =>
                  setCustom({ ...custom, to: event.target.value })
                }
              />
            </>
          )}
          <input
            type="search"
            aria-label="搜尋交易"
            placeholder="搜尋對象、備註、分類…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <button
            type="button"
            aria-expanded={showFilters}
            aria-controls="fin-advanced-filters"
            onClick={() => setShowFilters((value) => !value)}
          >
            篩選{activeFilters ? `（${activeFilters}）` : ''}
          </button>
        </div>
        {showFilters && (
          <div id="fin-advanced-filters" className="fin-filters">
            <select
              aria-label="帳戶篩選"
              value={accountFilter}
              onChange={(event) => props.onAccountFilter(event.target.value)}
            >
              <option value="">全部帳戶</option>
              {overview.accounts.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <select
              aria-label="分類篩選"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="">全部分類</option>
              {allPaths.map((path) => (
                <option key={path} value={path}>
                  {path}
                </option>
              ))}
            </select>
            <select
              aria-label="類型篩選"
              value={kind}
              onChange={(event) => setKind(event.target.value)}
            >
              <option value="">全部類型</option>
              <option value="expense">支出</option>
              <option value="income">收入</option>
              <option value="transfer">轉帳</option>
            </select>
            <select
              aria-label="狀態篩選"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="">全部狀態</option>
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            {overview.tags.length > 0 && (
              <select
                aria-label="標籤篩選"
                value={tag}
                onChange={(event) => setTag(event.target.value)}
              >
                <option value="">全部標籤</option>
                {overview.tags.map((item) => (
                  <option key={item} value={item}>
                    #{item}
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label="分組"
              value={groupBy}
              onChange={(event) => setGroupBy(event.target.value as GroupBy)}
            >
              <option value="none">不分組</option>
              <option value="date">依日期</option>
              <option value="month">依月份</option>
              <option value="category">依分類</option>
              <option value="account">依帳戶</option>
            </select>
            <label className="fin-check">
              <input
                type="checkbox"
                checked={deleted}
                onChange={(event) => setDeleted(event.target.checked)}
              />
              包含已刪除
            </label>
            <button
              type="button"
              onClick={clearFilters}
              disabled={!activeFilters}
            >
              清除進階篩選
            </button>
          </div>
        )}
      </div>
      <div className="fin-category-actions fin-io">
        <button type="button" onClick={() => setImporting(true)}>
          匯入 CSV
        </button>
        <button
          type="button"
          disabled={!entries.length}
          onClick={() => {
            const rows: (string | number)[][] = [
              [
                '日期',
                '類型',
                '對象',
                '分類',
                '帳戶',
                '轉入帳戶',
                '金額',
                '幣別',
                '狀態',
                '標籤',
                '備註',
              ],
              ...entries.map((entry) => [
                entry.date,
                {
                  income: '收入',
                  expense: '支出',
                  transfer: '轉帳',
                  trade: '投資',
                }[entry.kind],
                entry.payee,
                entryCategory(entry),
                accountName(entry.accountId),
                entry.toAccountId ? accountName(entry.toAccountId) : '',
                amountText(
                  signedAmount(entry, accountFilter || undefined) ||
                    entry.amount,
                  entry.currency
                ),
                entry.currency,
                STATUS_LABELS[entry.status],
                entry.tags,
                entry.memo,
              ]),
            ];
            const link = document.createElement('a');
            link.href = URL.createObjectURL(
              new Blob([reportCsv(rows)], { type: 'text/csv' })
            );
            link.download = `交易-${range.from || '全部'}-${range.to || ''}.csv`;
            link.click();
            URL.revokeObjectURL(link.href);
          }}
        >
          匯出 CSV
        </button>
      </div>
      {importing && (
        <ImportDialog
          overview={overview}
          call={call}
          onClose={() => setImporting(false)}
          onDone={(text) => {
            setImporting(false);
            refresh(text);
          }}
          onError={onError}
        />
      )}
      <div className="fin-tx-summary">
        <p className="fin-summary" aria-live="polite">
          {entries.length} 筆{more ? '（只顯示最近 2000 筆，請縮小範圍）' : ''}
          {Object.entries(flows).map(([currency, flow]) => (
            <span key={currency}>
              {' · '}收入 {money(flow.income, currency)} · 支出{' '}
              {money(flow.expense, currency)}
            </span>
          ))}
        </p>
        <button
          type="button"
          className="fin-tx-select"
          aria-pressed={selecting}
          onClick={() => {
            if (selecting) setSelected(new Set());
            setSelecting(!selecting);
          }}
        >
          {selecting ? '完成' : '選取'}
        </button>
      </div>
      {selected.size > 0 && (
        <div className="fin-bulk" role="toolbar" aria-label="選取的交易">
          <span>已選取 {selected.size} 筆</span>
          <input
            aria-label="批次分類"
            placeholder="改為分類…"
            list="fin-all-categories"
            value={bulkCategory}
            onChange={(event) => setBulkCategory(event.target.value)}
          />
          <button type="button" onClick={() => void bulk('category')}>
            套用分類
          </button>
          <button type="button" onClick={() => void bulk('cleared')}>
            <Check size={14} aria-hidden="true" /> 標為已結清
          </button>
          <button
            type="button"
            className="fin-danger"
            onClick={() => void bulk('delete')}
          >
            <Trash2 size={14} aria-hidden="true" /> 刪除
          </button>
          <datalist id="fin-all-categories">
            {allPaths.map((path) => (
              <option key={path} value={path} />
            ))}
          </datalist>
        </div>
      )}
      {entries.length === 0 ? (
        <p className="fin-empty">這個範圍沒有交易。</p>
      ) : (
        <div className="fin-table-scroll">
          <table
            className="fin-table fin-tx-table"
            data-group={groupBy}
            data-selecting={selecting || selected.size > 0 || undefined}
          >
            <thead>
              <tr>
                <th scope="col">
                  <input
                    type="checkbox"
                    aria-label="全選"
                    checked={selected.size === entries.length}
                    onChange={(event) =>
                      setSelected(
                        event.target.checked
                          ? new Set(entries.map((entry) => entry.id))
                          : new Set()
                      )
                    }
                  />
                </th>
                <th scope="col">日期</th>
                <th scope="col">對象／備註</th>
                <th scope="col">分類</th>
                <th scope="col">帳戶</th>
                <th scope="col" className="fin-num">
                  金額
                </th>
                {accountFilter && (
                  <th scope="col" className="fin-num">
                    餘額
                  </th>
                )}
                <th scope="col">狀態</th>
                <th scope="col">
                  <span className="fin-visually-hidden">操作</span>
                </th>
              </tr>
            </thead>
            {groups.map((group) => (
              <tbody key={group.key || 'all'}>
                {group.label && (
                  <tr className="fin-group">
                    <th colSpan={accountFilter ? 9 : 8} scope="rowgroup">
                      {group.label}
                      <small>
                        {Object.entries(totals(group.entries))
                          .map(
                            ([currency, flow]) =>
                              `${rowMoney(flow.income - flow.expense, currency, overview.baseCurrency)}`
                          )
                          .join(' · ')}
                      </small>
                    </th>
                  </tr>
                )}
                {group.entries.map((entry) => {
                  const amount = signedAmount(
                    entry,
                    accountFilter || undefined
                  );
                  // The filtered account's side of a cross-currency transfer.
                  const shownCurrency =
                    accountFilter &&
                    entry.toAccountId === accountFilter &&
                    entry.toCurrency
                      ? entry.toCurrency
                      : entry.currency;
                  return (
                    <tr
                      key={entry.id}
                      className={entry.deleted ? 'fin-deleted' : undefined}
                      aria-label={`${entry.date} ${entry.payee || entryCategory(entry)}`}
                    >
                      <td className="fin-tx-check">
                        <input
                          type="checkbox"
                          aria-label={`選取 ${entry.payee || entryCategory(entry)}`}
                          checked={selected.has(entry.id)}
                          onChange={(event) => {
                            const next = new Set(selected);
                            if (event.target.checked) next.add(entry.id);
                            else next.delete(entry.id);
                            setSelected(next);
                          }}
                        />
                      </td>
                      <td className="fin-tx-date">{entry.date}</td>
                      <td className="fin-tx-payee">
                        <strong>{entry.payee || '—'}</strong>
                        {entry.receipts?.length ? (
                          <small>📎 {entry.receipts.length} 張收據</small>
                        ) : null}
                        {entry.memo && <small>{entry.memo}</small>}
                        {entry.tags && (
                          <small className="fin-tags">
                            {entry.tags
                              .split(',')
                              .map((item) => `#${item}`)
                              .join(' ')}
                          </small>
                        )}
                        {entry.pagePath && (
                          <button
                            type="button"
                            className="fin-link"
                            onClick={() =>
                              props.onOpenPage(entry.pagePath as string)
                            }
                          >
                            {entry.pageTitle || '相關筆記'}
                          </button>
                        )}
                      </td>
                      <td className="fin-tx-category">
                        {entry.kind === 'transfer' && (
                          <ArrowLeftRight size={13} aria-hidden="true" />
                        )}{' '}
                        {entryCategory(entry)}
                      </td>
                      <td className="fin-tx-account">
                        {accountName(entry.accountId)}
                        {entry.toAccountId &&
                          ` → ${accountName(entry.toAccountId)}`}
                      </td>
                      <td
                        className={`fin-num fin-tx-amount ${amount < 0 ? 'fin-out' : amount > 0 ? 'fin-in' : ''}`}
                      >
                        {rowMoney(
                          entry.kind === 'transfer' && !accountFilter
                            ? entry.amount
                            : amount,
                          shownCurrency,
                          overview.baseCurrency
                        )}
                        {entry.toCurrency &&
                          entry.toCurrency !== entry.currency &&
                          !accountFilter && (
                            <small>
                              →{' '}
                              {rowMoney(
                                entry.toAmount ?? 0,
                                entry.toCurrency,
                                overview.baseCurrency
                              )}
                            </small>
                          )}
                      </td>
                      {accountFilter && (
                        <td className="fin-num fin-tx-balance">
                          {entry.balance == null
                            ? ''
                            : money(entry.balance, shownCurrency)}
                        </td>
                      )}
                      <td className="fin-tx-status">
                        <button
                          type="button"
                          className={`fin-status-chip ${entry.status}`}
                          aria-label={`狀態：${STATUS_LABELS[entry.status]}`}
                          title={
                            entry.status === 'reconciled'
                              ? '已核對（對帳後鎖定）'
                              : '點擊切換已結清'
                          }
                          disabled={
                            Boolean(entry.deleted) ||
                            entry.status === 'reconciled'
                          }
                          onClick={() => void toggleStatus(entry)}
                        >
                          {STATUS_LABELS[entry.status]}
                        </button>
                      </td>
                      <td className="fin-tx-edit">
                        {entry.deleted ? (
                          <button
                            type="button"
                            aria-label={`還原 ${entry.payee || entryCategory(entry)}`}
                            onClick={async () => {
                              try {
                                const result = await call(
                                  '/transaction-state',
                                  {
                                    id: entry.id,
                                    revision: entry.revision,
                                    deleted: false,
                                  }
                                );
                                refresh(savedText('已還原', wasQueued(result)));
                              } catch (reason) {
                                onError(message(reason));
                              }
                            }}
                          >
                            <RotateCcw size={14} aria-hidden="true" />
                          </button>
                        ) : entry.kind === 'trade' || entry.tradeId ? (
                          <small
                            className="fin-muted"
                            title="投資買賣請在「投資」分頁修改"
                          >
                            投資
                          </small>
                        ) : (
                          <button
                            type="button"
                            className="fin-tx-open"
                            aria-label={`編輯 ${entry.payee || entryCategory(entry)}`}
                            onClick={() => setEditing(entry)}
                          >
                            <Pencil size={14} aria-hidden="true" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
        </div>
      )}
      {editing && (
        <TransactionEditor
          entry={editing}
          workspace={workspace}
          overview={overview}
          call={call}
          onClose={() => setEditing(null)}
          onSaved={(text) => {
            setEditing(null);
            refresh(text);
          }}
          onError={onError}
        />
      )}
    </div>
  );
}
