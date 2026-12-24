import { useCallback, useEffect, useRef, useState } from 'react';
import { CURRENCY_LIST } from '../../../scripts/finance/finance-currencies.mjs';
import { FinanceView } from '../FinanceView';
import {
  type FinanceData,
  financeAmount,
  localFinanceMonth,
} from '../finance-types';
import { uniqueId } from './browser-utils';

/** US tickers start with a letter; Taiwan codes with a digit. */
const isUsSymbol = (symbol: string) => /^[A-Z]/.test(symbol);

const today = () => {
  const d = new Date();
  return `${localFinanceMonth()}-${String(d.getDate()).padStart(2, '0')}`;
};
async function request(
  path: string,
  route: string,
  payload?: Record<string, unknown>,
  month?: string
) {
  const url = `/api/workspace/finance${route}${payload ? '' : `?${new URLSearchParams({ path, ...(month ? { month } : {}) })}`}`;
  const response = await fetch(url, {
    method: payload ? 'POST' : 'GET',
    headers: payload ? { 'Content-Type': 'application/json' } : undefined,
    body: payload ? JSON.stringify({ ...payload, path }) : undefined,
    cache: 'no-store',
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || '財務資料暫時無法使用');
  return data;
}
export function FinancePanel({
  path,
  month: configuredMonth,
  currency = 'TWD',
  readOnly = false,
  onViewChange,
}: {
  path: string;
  month?: string;
  currency?: string;
  readOnly?: boolean;
  onViewChange: (patch: Record<string, string>) => void;
}) {
  const month = configuredMonth || localFinanceMonth();
  const key = `${path}:${month}`;
  const [snapshot, setSnapshot] = useState<{
    key: string;
    data: FinanceData;
  }>();
  const data = snapshot?.key === key ? snapshot.data : undefined;
  const [error, setError] = useState(''),
    [status, setStatus] = useState(''),
    [busy, setBusy] = useState(false);
  const busyRef = useRef(false),
    sequence = useRef(0);
  const [accountName, setAccountName] = useState(''),
    [accountCurrency, setAccountCurrency] = useState('TWD'),
    [opening, setOpening] = useState('0');
  const [kind, setKind] = useState('expense'),
    [amount, setAmount] = useState(''),
    [accountId, setAccountId] = useState(''),
    [toAccountId, setToAccountId] = useState('');
  const [date, setDate] = useState(today),
    [payee, setPayee] = useState(''),
    [category, setCategory] = useState(''),
    [memo, setMemo] = useState('');
  const [symbol, setSymbol] = useState(''),
    [showDeleted, setShowDeleted] = useState(false);
  const transactionId = useRef(uniqueId()),
    accountRequestId = useRef(uniqueId());
  const load = useCallback(async () => {
    const ticket = ++sequence.current;
    try {
      const next = await request(path, '', undefined, month);
      if (ticket === sequence.current)
        setSnapshot({ key: `${path}:${month}`, data: next });
    } catch (cause) {
      if (ticket === sequence.current) {
        setSnapshot(undefined);
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    }
  }, [path, month]);
  useEffect(() => {
    setError('');
    void load();
    const changed = () => void load();
    window.addEventListener('finance:changed', changed);
    return () => {
      sequence.current++;
      window.removeEventListener('finance:changed', changed);
    };
  }, [load]);
  const execute = async (
    route: string,
    payload: Record<string, unknown>,
    message: string,
    success?: () => void
  ) => {
    if (busyRef.current || readOnly) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await request(path, route, payload);
      success?.();
      setStatus(message);
      window.dispatchEvent(new Event('finance:changed'));
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      if (message.startsWith('財務來源：')) setSnapshot(undefined);
      setError(message);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const exportJson = async () => {
    try {
      const result = await request(path, '/export');
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(result, null, 2)], {
          type: 'application/json',
        })
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = `finance-${result.workspace}-${today()}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      if (message.startsWith('財務來源：')) setSnapshot(undefined);
      setError(message);
    }
  };
  return (
    <section
      className="finance-view cms-workspace-surface"
      aria-label="筆記財務資料"
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header className="finance-header">
        <div>
          <strong>財務資料</strong>
          <small>私人 · 連結到這篇筆記</small>
        </div>
        <button
          type="button"
          onClick={() => {
            setError('');
            void load();
          }}
        >
          重新載入
        </button>
      </header>
      <div className="finance-view-options">
        <label>
          月份
          <input
            type="month"
            aria-label="財務月份"
            value={month}
            disabled={readOnly}
            onChange={(event) => {
              if (/^\d{4}-(0[1-9]|1[0-2])$/.test(event.target.value))
                onViewChange({ month: event.target.value });
            }}
          />
        </label>
        <label>
          報表幣別
          <select
            aria-label="報表幣別"
            value={currency}
            disabled={readOnly}
            onChange={(event) => onViewChange({ currency: event.target.value })}
          >
            {CURRENCY_LIST.map(([code]) => code).map((unit) => (
              <option key={unit}>{unit}</option>
            ))}
          </select>
        </label>
      </div>
      {error && (
        <p role="alert" className="finance-error">
          {error}
        </p>
      )}
      {status && <p role="status">{status}</p>}
      {!data ? (
        <p>
          {error
            ? '資料暫時無法使用。修復來源或還原筆記後，按「重新載入」。'
            : '載入中；新筆記請先儲存再使用財務資料。'}
        </p>
      ) : (
        <>
          <FinanceView data={data} currency={currency} reportOnly />
          <details
            open={data.accounts.length === 0 ? true : undefined}
            className="finance-account-settings"
          >
            <summary>帳戶與期初餘額</summary>
            <ul className="finance-account-list">
              {data.accounts.map((a) => (
                <li key={a.id}>
                  <span>{a.name}</span>
                  <strong>{financeAmount(a.balance, a.currency)}</strong>
                </li>
              ))}
            </ul>
            {!readOnly && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void execute(
                    '/accounts',
                    {
                      id: accountRequestId.current,
                      name: accountName,
                      currency: accountCurrency,
                      opening,
                    },
                    '帳戶已建立',
                    () => {
                      accountRequestId.current = uniqueId();
                      setAccountName('');
                      setOpening('0');
                    }
                  );
                }}
              >
                <fieldset disabled={busy}>
                  <legend>新增帳戶</legend>
                  <div className="finance-fields">
                    <label>
                      帳戶名稱
                      <input
                        required
                        maxLength={80}
                        value={accountName}
                        onChange={(e) => setAccountName(e.target.value)}
                        placeholder="例如：現金"
                      />
                    </label>
                    <label>
                      帳戶幣別
                      <select
                        value={accountCurrency}
                        onChange={(e) => setAccountCurrency(e.target.value)}
                      >
                        {CURRENCY_LIST.map(([code]) => code).map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      期初餘額
                      <input
                        required
                        inputMode="decimal"
                        value={opening}
                        onChange={(e) => setOpening(e.target.value)}
                      />
                    </label>
                  </div>
                  <button type="submit">建立帳戶</button>
                </fieldset>
              </form>
            )}
            <p>餘額包含全部日期的有效交易；期初餘額與轉帳不列入收支。</p>
          </details>
          {!readOnly && data.accounts.length > 0 && (
            <details className="finance-entry-form">
              <summary>＋ 記一筆收支／轉帳</summary>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void execute(
                    '/transactions',
                    {
                      id: transactionId.current,
                      kind,
                      accountId: accountId || data.accounts[0].id,
                      toAccountId,
                      amount,
                      date,
                      payee,
                      category,
                      memo,
                    },
                    date.slice(0, 7) === month
                      ? '紀錄已儲存'
                      : '紀錄已儲存，請切換到交易日期所在月份查看',
                    () => {
                      transactionId.current = uniqueId();
                      setAmount('');
                      setPayee('');
                      setMemo('');
                    }
                  );
                }}
              >
                <fieldset disabled={busy}>
                  <legend>新增紀錄</legend>
                  <div className="finance-fields">
                    <label>
                      類型
                      <select
                        aria-label="類型"
                        value={kind}
                        onChange={(e) => setKind(e.target.value)}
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
                        required
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                      />
                    </label>
                    <label>
                      {kind === 'transfer' ? '轉出帳戶' : '使用帳戶'}
                      <select
                        aria-label={
                          kind === 'transfer' ? '轉出帳戶' : '使用帳戶'
                        }
                        value={accountId || data.accounts[0].id}
                        onChange={(e) => setAccountId(e.target.value)}
                      >
                        {data.accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} · {a.currency}
                          </option>
                        ))}
                      </select>
                    </label>
                    {kind === 'transfer' && (
                      <label>
                        轉入帳戶
                        <select
                          aria-label="轉入帳戶"
                          required
                          value={toAccountId}
                          onChange={(e) => setToAccountId(e.target.value)}
                        >
                          <option value="">選擇同幣帳戶</option>
                          {data.accounts
                            .filter(
                              (a) =>
                                a.id !== (accountId || data.accounts[0].id) &&
                                a.currency ===
                                  data.accounts.find(
                                    (a) =>
                                      a.id ===
                                      (accountId || data.accounts[0].id)
                                  )?.currency
                            )
                            .map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name}
                              </option>
                            ))}
                        </select>
                      </label>
                    )}
                    <label>
                      金額
                      <input
                        required
                        inputMode="decimal"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder="0.00"
                      />
                    </label>
                    {kind !== 'transfer' && (
                      <label>
                        分類
                        <input
                          maxLength={80}
                          value={category}
                          onChange={(e) => setCategory(e.target.value)}
                          placeholder="例如：飲食"
                        />
                      </label>
                    )}
                    <label>
                      對象
                      <input
                        maxLength={200}
                        value={payee}
                        onChange={(e) => setPayee(e.target.value)}
                      />
                    </label>
                  </div>
                  <label>
                    說明
                    <textarea
                      maxLength={2000}
                      value={memo}
                      onChange={(e) => setMemo(e.target.value)}
                      rows={2}
                    />
                  </label>
                  <div className="finance-entry-actions">
                    <button type="submit">儲存紀錄</button>
                    <button
                      type="button"
                      onClick={() => {
                        transactionId.current = uniqueId();
                        setAmount('');
                        setPayee('');
                        setMemo('');
                        setError('');
                        setStatus('已清空表單，既有紀錄仍保留');
                        void load();
                      }}
                    >
                      清空表單／另記一筆
                    </button>
                  </div>
                </fieldset>
              </form>
            </details>
          )}
          <div className="finance-list-header">
            <strong>{month} 紀錄</strong>
            <label>
              <input
                type="checkbox"
                checked={showDeleted}
                onChange={(e) => setShowDeleted(e.target.checked)}
              />
              包含已刪除
            </label>
          </div>
          <div
            className="finance-table-scroll"
            role="region"
            aria-label="收支紀錄表"
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th>日期／對象</th>
                  <th>帳戶／分類</th>
                  <th>金額</th>
                  <th>筆記／操作</th>
                </tr>
              </thead>
              <tbody>
                {data.entries
                  .filter((row) => showDeleted || !row.deleted)
                  .map((row) => (
                    <tr
                      key={row.id}
                      data-deleted={row.deleted ? 'true' : undefined}
                    >
                      <td>
                        {row.date}
                        <small>
                          {row.payee ||
                            {
                              income: '收入',
                              expense: '支出',
                              transfer: '轉帳',
                            }[row.kind]}
                        </small>
                        {row.memo && <small>{row.memo}</small>}
                      </td>
                      <td>
                        {row.postings.map((p) => (
                          <small key={p.accountId}>{p.name}</small>
                        ))}
                        <small>{row.category}</small>
                      </td>
                      <td>
                        {row.postings.map((p) => (
                          <small key={p.accountId}>
                            {financeAmount(p.amount, p.currency)}
                          </small>
                        ))}
                      </td>
                      <td>
                        {row.pagePath ? (
                          <a
                            href={`/notes?path=${encodeURIComponent(row.pagePath)}`}
                          >
                            {row.pageTitle || '來源筆記'}
                          </a>
                        ) : (
                          <small>關聯筆記</small>
                        )}
                        {!readOnly && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void execute(
                                '/transaction-state',
                                {
                                  id: row.id,
                                  revision: row.revision,
                                  deleted: !row.deleted,
                                },
                                row.deleted
                                  ? '紀錄已還原'
                                  : '紀錄已刪除，可顯示已刪除紀錄後還原'
                              )
                            }
                          >
                            {row.deleted ? '還原' : '刪除'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {!data.entries.some((row) => showDeleted || !row.deleted) && (
            <p>這個月份尚無紀錄。可先建立帳戶，再記下第一筆收支。</p>
          )}
          <small className="finance-table-hint">
            左右滑動表格以查看全部欄位。
          </small>
          <small>表格最多顯示本月最近 200 筆；報表包含本月全部有效紀錄。</small>
          <details className="finance-market">
            <summary>股票觀察清單 · 台股與美股收盤</summary>
            <p>
              台股為 TWSE 上市與 TPEx 上櫃收盤價（TWD）；美股為 Tiingo
              收盤價（USD，需在「設定 →
              行情」填寫金鑰）。每個交易日下午自動同步，美股為前一晚收盤；不是盤中即時報價。
            </p>
            {!readOnly && (
              <>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void execute(
                      '/watchlist',
                      { symbol: symbol.trim().toUpperCase() },
                      '觀察代號已新增',
                      () => setSymbol('')
                    );
                  }}
                >
                  <fieldset disabled={busy}>
                    <label>
                      台股或美股代號
                      <input
                        required
                        value={symbol}
                        maxLength={10}
                        onChange={(e) => setSymbol(e.target.value)}
                        placeholder="2330 或 VT"
                      />
                    </label>
                    <button type="submit">加入觀察清單</button>
                  </fieldset>
                </form>
                <button
                  type="button"
                  disabled={busy || !data.watchlist.length}
                  onClick={() => void execute('/sync', {}, '盤後行情已更新')}
                >
                  {busy ? '處理中…' : '同步盤後行情'}
                </button>
              </>
            )}
            {data.sync?.error && (
              <p role="alert">{data.sync.error}。保留上次成功行情。</p>
            )}
            <ul className="finance-quotes">
              {data.watchlist.map((stock) => (
                <li key={stock.symbol}>
                  <div>
                    <a
                      href={
                        isUsSymbol(stock.symbol)
                          ? `https://www.tiingo.com/${encodeURIComponent(stock.symbol.replaceAll('.', '-').toLowerCase())}/overview`
                          : `https://www.twse.com.tw/zh/trading/historical/stock-day.html?stockNo=${encodeURIComponent(stock.symbol)}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {stock.symbol} {stock.name}
                    </a>
                    {!readOnly && (
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`移除 ${stock.symbol}`}
                        onClick={() =>
                          void execute(
                            '/watchlist',
                            { symbol: stock.symbol, active: false },
                            '已移除觀察代號；重新加入可保留舊行情'
                          )
                        }
                      >
                        移除
                      </button>
                    )}
                    <strong>
                      {stock.priceMinor === null
                        ? '尚未取得行情'
                        : financeAmount(
                            stock.priceMinor,
                            isUsSymbol(stock.symbol) ? 'USD' : 'TWD'
                          )}
                    </strong>
                  </div>
                  <small>
                    交易日：{stock.tradeDate || '—'} · 擷取：
                    {stock.fetchedAt
                      ? new Date(stock.fetchedAt).toLocaleString('zh-TW')
                      : '—'}{' '}
                    · 來源 {isUsSymbol(stock.symbol) ? 'Tiingo' : 'TWSE'}
                  </small>
                </li>
              ))}
            </ul>
          </details>
          <footer>
            <button type="button" onClick={() => void exportJson()}>
              匯出此工作區財務 JSON
            </button>
            <small>
              財務紀錄獨立儲存；編輯器的復原只影響筆記排版。更正紀錄請刪除後重建，刪除可還原。
            </small>
          </footer>
        </>
      )}
    </section>
  );
}
