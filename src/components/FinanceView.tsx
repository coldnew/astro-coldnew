import type { FinanceData } from './finance-types';
import { financeAmount } from './finance-types';

/** No database or private API dependency: static output can never read the ledger. */
export function FinanceView({
  data,
  currency = 'TWD',
  reportOnly = false,
}: {
  data?: FinanceData;
  currency?: string;
  month?: string;
  reportOnly?: boolean;
}) {
  if (!data)
    return (
      <aside className="finance-view finance-private-placeholder">
        私人財務檢視：請在筆記工作區中開啟。此檢視不會公開到 Blog。
      </aside>
    );
  const totals = data.totals.filter((row) => row.currency === currency);
  const income = totals
    .filter((row) => row.kind === 'income')
    .reduce((n, row) => n + row.amount, 0);
  const expenses = totals
    .filter((row) => row.kind === 'expense')
    .sort((a, b) => a.amount - b.amount);
  const expense = -expenses.reduce((n, row) => n + row.amount, 0);
  const max = Math.max(...expenses.map((row) => -row.amount), 1);
  return (
    <div className="finance-report">
      <div
        className="finance-metrics"
        role="group"
        aria-label={`${data.month} ${currency} 收支摘要`}
      >
        <div>
          <span>收入</span>
          <strong>{financeAmount(income, currency)}</strong>
        </div>
        <div>
          <span>支出</span>
          <strong>{financeAmount(expense, currency)}</strong>
        </div>
        <div>
          <span>收支差額</span>
          <strong>{financeAmount(income - expense, currency)}</strong>
        </div>
      </div>
      <section className="finance-chart" aria-label="支出分類圖">
        <strong>支出分類 · {currency}</strong>
        {!expenses.length ? (
          <p>這個月份尚無此幣別的支出。</p>
        ) : (
          <ul>
            {expenses.map((row) => (
              <li key={row.category}>
                <div>
                  <span>{row.category}</span>
                  <span>{financeAmount(-row.amount, currency)}</span>
                </div>
                <div className="finance-bar-track">
                  <span style={{ width: `${(-row.amount / max) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      {!reportOnly && (
        <div className="finance-view">
          <strong>{data.month} 私人財務紀錄</strong>
          <ul className="finance-account-list">
            {data.accounts.map((account) => (
              <li key={account.id}>
                <span>{account.name}</span>
                <strong>
                  {financeAmount(account.balance, account.currency)}
                </strong>
              </li>
            ))}
          </ul>
          <div className="finance-table-scroll">
            <table>
              <thead>
                <tr>
                  <th>日期</th>
                  <th>對象／分類</th>
                  <th>金額</th>
                </tr>
              </thead>
              <tbody>
                {data.entries
                  .filter((row) => !row.deleted)
                  .map((row) => (
                    <tr key={row.id}>
                      <td>{row.date}</td>
                      <td>
                        {row.payee || row.kind}
                        <small>{row.category}</small>
                        <small>{row.memo}</small>
                      </td>
                      <td>
                        {row.postings.map((posting) => (
                          <small key={posting.accountId}>
                            {posting.name}{' '}
                            {financeAmount(posting.amount, posting.currency)}
                          </small>
                        ))}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <ul className="finance-quotes">
            {data.watchlist.map((stock) => (
              <li key={stock.symbol}>
                <div>
                  <span>
                    {stock.symbol} {stock.name}
                  </span>
                  <strong>
                    {stock.priceMinor === null
                      ? '尚無行情'
                      : financeAmount(
                          stock.priceMinor,
                          /^[A-Z]/.test(stock.symbol) ? 'USD' : 'TWD'
                        )}
                  </strong>
                </div>
                <small>
                  {/^[A-Z]/.test(stock.symbol) ? 'Tiingo 收盤' : 'TWSE 盤後'} ·
                  交易日 {stock.tradeDate || '—'} · 擷取{' '}
                  {stock.fetchedAt || '—'}
                </small>
              </li>
            ))}
          </ul>
          {data.sync?.error && <p>{data.sync.error}。保留上次成功行情。</p>}
        </div>
      )}
    </div>
  );
}
