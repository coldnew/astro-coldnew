import { Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { uniqueId } from '../browser-utils';
import { amountText, dayText, money } from '../finance-app-model';
import { ask, askText } from './ask';
import type { Shared } from './finance-types';
import type { TradeDraft } from './InvestmentAccount';
import { PortfolioSections } from './PortfolioSections';
import { StockSheet } from './StockSheet';
import { message } from './use-finance';
import { Watchlist } from './Watchlist';
import type { WatchRow } from './watch-rows';

export type Holding = {
  accountId: string;
  symbol: string;
  name: string;
  currency: string;
  quantity: string;
  cost: number;
  average: string;
  price: string | null;
  priceDate: string;
  priceSource: string;
  value: number;
  unrealized: number;
  realized: number;
  dividends: number;
};
export type Trade = {
  id: string;
  accountId: string;
  symbol: string;
  name: string;
  date: string;
  kind: 'buy' | 'sell' | 'dividend' | 'split';
  quantity: string;
  price: string;
  amount: number;
  fee: number;
  memo: string;
};
export const TRADE_LABELS: Record<Trade['kind'], string> = {
  buy: '買入',
  sell: '賣出',
  dividend: '股利',
  split: '拆股',
};
const percent = (part: number, whole: number) =>
  whole ? `${part >= 0 ? '+' : ''}${((part / whole) * 100).toFixed(1)}%` : '';

/** Holdings with cost and gains, trades, and prices for investment accounts. */
export function InvestmentsTab({
  workspace,
  overview,
  call,
  version,
  onSaved,
  onError,
  draft,
  onShowStock,
}: Shared & {
  draft?: TradeDraft;
  onShowStock?: (accountId: string, symbol: string) => void;
}) {
  const brokers = overview.accounts.filter(
    (item) => item.type === 'investment' && !item.archived
  );
  const [accountId, setAccountId] = useState('');
  const [data, setData] = useState<{ holdings: Holding[]; trades: Trade[] }>();
  const [local, setLocal] = useState(0);
  const [watching, setWatching] = useState<WatchRow | null>(null);
  const [form, setForm] = useState({
    kind: 'buy' as Trade['kind'],
    accountId: brokers[0]?.id ?? '',
    symbol: '',
    name: '',
    date: dayText(new Date()),
    quantity: '',
    price: '',
    fee: '',
    amount: '',
    ...draft,
  });
  const quantityRef = useRef<HTMLInputElement>(null);
  // A stock page's 買入／賣出: the form starts filled in, at the share count.
  // biome-ignore lint/correctness/useExhaustiveDependencies: on open only
  useEffect(() => {
    if (!draft) return;
    quantityRef.current?.scrollIntoView({ block: 'center' });
    quantityRef.current?.focus();
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: version and local mean reload
  useEffect(() => {
    let live = true;
    call<{ holdings: Holding[]; trades: Trade[] }>(
      '/investments',
      undefined,
      accountId ? { accountId } : {}
    )
      .then((next) => live && setData(next))
      .catch((reason) => live && onError(message(reason)));
    return () => {
      live = false;
    };
  }, [call, accountId, version, local]);
  const act = async (
    route: string,
    payload: Record<string, unknown>,
    text: string
  ) => {
    try {
      await call(route, payload);
      setLocal((n) => n + 1);
      onSaved(text);
      return true;
    } catch (reason) {
      onError(message(reason));
      return false;
    }
  };
  if (watching)
    return (
      <StockSheet
        call={call}
        onError={onError}
        version={version + local}
        workspace={workspace}
        watching
        holding={{
          accountId: '',
          symbol: watching.symbol,
          name: watching.name,
          currency: watching.currency,
          quantity: '0',
          cost: 0,
          average: '0',
          price: watching.price === null ? null : String(watching.price),
          priceDate: watching.date,
          priceSource: '',
          value: 0,
          unrealized: 0,
          realized: 0,
          dividends: 0,
        }}
        trades={[]}
        accountName="投資"
        onBack={() => setWatching(null)}
        onTrade={() => {}}
      />
    );
  // The watchlist needs no broker: watching prices comes before trading.
  if (!brokers.length)
    return (
      <div className="fin-investments">
        <Watchlist
          call={call}
          version={version + local}
          workspace={workspace}
          holdings={[]}
          onSaved={onSaved}
          onError={onError}
          onShowWatch={setWatching}
        />
        <p className="fin-empty">
          還沒有投資帳戶。在「帳戶」新增類型為「投資」的帳戶（例如證券戶），就能記錄買賣、股利與持股。
        </p>
      </div>
    );
  const name = (id: string) =>
    overview.accounts.find((item) => item.id === id)?.name ?? '';
  const held =
    data?.holdings.filter(
      (item) => Number(item.quantity) > 0 || item.realized || item.dividends
    ) ?? [];
  const byCurrency = held.reduce<
    Record<
      string,
      { value: number; cost: number; realized: number; dividends: number }
    >
  >((sum, item) => {
    sum[item.currency] ??= { value: 0, cost: 0, realized: 0, dividends: 0 };
    const row = sum[item.currency];
    row.value += item.value;
    row.cost += item.cost;
    row.realized += item.realized;
    row.dividends += item.dividends;
    return sum;
  }, {});
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const ok = await act(
      '/trades',
      {
        id: uniqueId(),
        ...form,
        symbol: form.symbol.trim().toUpperCase(),
        fee: form.fee.trim() || undefined,
        amount: form.amount.trim() || undefined,
      },
      `已記錄${TRADE_LABELS[form.kind]} ${form.symbol.trim().toUpperCase()}`
    );
    if (ok) setForm({ ...form, quantity: '', price: '', fee: '', amount: '' });
  };
  return (
    <div className="fin-investments">
      <div className="fin-filters">
        <select
          aria-label="投資帳戶"
          value={accountId}
          onChange={(event) => setAccountId(event.target.value)}
        >
          <option value="">全部投資帳戶</option>
          {brokers.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={async () => {
            try {
              const result = await call<{ updated: number; error?: string }>(
                '/prices/sync',
                {}
              );
              setLocal((n) => n + 1);
              // One source can fail while the other updates.
              if (result.error)
                onError(`已更新 ${result.updated} 檔；${result.error}`);
              else
                onSaved(
                  `已更新 ${result.updated} 檔收盤價（台股 TWSE、美股 Tiingo）`
                );
            } catch (reason) {
              onError(message(reason));
            }
          }}
        >
          更新收盤價
        </button>
      </div>
      {!accountId && (
        <Watchlist
          call={call}
          version={version + local}
          workspace={workspace}
          holdings={data?.holdings ?? []}
          onSaved={onSaved}
          onError={onError}
          onShowStock={onShowStock}
          onShowWatch={setWatching}
        />
      )}
      {Object.entries(byCurrency).map(([currency, sum]) => (
        <div
          key={currency}
          className="fin-metric-group"
          role="group"
          aria-label={`投資合計 ${currency}`}
        >
          <div>
            <span>市值</span>
            <strong>{money(sum.value, currency)}</strong>
            <small>成本 {money(sum.cost, currency)}</small>
          </div>
          <div>
            <span>未實現損益</span>
            <strong className={sum.value - sum.cost < 0 ? 'fin-out' : 'fin-in'}>
              {money(sum.value - sum.cost, currency)}
            </strong>
            <small>{percent(sum.value - sum.cost, sum.cost)}</small>
          </div>
          <div>
            <span>已實現＋股利</span>
            <strong>{money(sum.realized + sum.dividends, currency)}</strong>
            <small>
              已實現 {money(sum.realized, currency)} · 股利{' '}
              {money(sum.dividends, currency)}
            </small>
          </div>
        </div>
      ))}
      {held.length ? (
        <div className="fin-table-scroll">
          <table className="fin-table fin-holdings-table" aria-label="持股">
            <thead>
              <tr>
                <th scope="col">代號</th>
                <th scope="col">帳戶</th>
                <th scope="col" className="fin-num">
                  數量
                </th>
                <th scope="col" className="fin-num">
                  平均成本
                </th>
                <th scope="col" className="fin-num">
                  現價
                </th>
                <th scope="col" className="fin-num">
                  市值
                </th>
                <th scope="col" className="fin-num">
                  未實現
                </th>
                <th scope="col" className="fin-num">
                  已實現＋股利
                </th>
                <th scope="col">
                  <span className="fin-visually-hidden">操作</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {held.map((item) => (
                <tr
                  key={`${item.accountId}-${item.symbol}`}
                  aria-label={`持股 ${item.symbol}`}
                >
                  <td>
                    <button
                      type="button"
                      className="fin-link-button fin-stock-link"
                      aria-label={`打開 ${item.symbol} 股票頁`}
                      onClick={() => onShowStock?.(item.accountId, item.symbol)}
                    >
                      <strong>{item.symbol}</strong>
                    </button>
                    {item.name && <small>{item.name}</small>}
                  </td>
                  <td>{name(item.accountId)}</td>
                  <td className="fin-num">{item.quantity}</td>
                  <td className="fin-num">
                    {/* The store keeps the exact decimal; 4 places is enough to read. */}
                    {Number(item.average).toLocaleString('zh-TW', {
                      maximumFractionDigits: 4,
                    })}
                  </td>
                  <td className="fin-num">
                    {item.price ?? '—'}
                    <small>
                      {item.priceDate} {item.priceSource}
                    </small>
                  </td>
                  <td className="fin-num">
                    {money(item.value, item.currency)}
                  </td>
                  <td
                    className={`fin-num ${item.unrealized < 0 ? 'fin-out' : 'fin-in'}`}
                  >
                    {money(item.unrealized, item.currency)}
                    <small>{percent(item.unrealized, item.cost)}</small>
                  </td>
                  <td className="fin-num">
                    {money(item.realized + item.dividends, item.currency)}
                  </td>
                  <td>
                    <button
                      type="button"
                      aria-label={`更新價格 ${item.symbol}`}
                      onClick={async () => {
                        const value = await askText(
                          `${item.symbol} 今天的價格`,
                          item.price ?? ''
                        );
                        if (value)
                          void act(
                            '/prices',
                            { symbol: item.symbol, price: value.trim() },
                            `已更新 ${item.symbol} 價格`
                          );
                      }}
                    >
                      價格
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="fin-muted">還沒有持股。</p>
      )}
      {/* Holdings first: they are what this tab is for; recording a trade is rarer. */}
      <form className="fin-quick" aria-label="記錄投資" onSubmit={submit}>
        <select
          aria-label="投資類型"
          value={form.kind}
          onChange={(event) =>
            setForm({ ...form, kind: event.target.value as Trade['kind'] })
          }
        >
          {Object.entries(TRADE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select
          aria-label="交易帳戶"
          value={form.accountId}
          onChange={(event) =>
            setForm({ ...form, accountId: event.target.value })
          }
        >
          {brokers.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <input
          aria-label="代號"
          placeholder="代號（2330、AAPL）"
          value={form.symbol}
          onChange={(event) => setForm({ ...form, symbol: event.target.value })}
        />
        <input
          aria-label="名稱"
          placeholder="名稱（選填）"
          value={form.name}
          onChange={(event) => setForm({ ...form, name: event.target.value })}
        />
        <input
          aria-label="投資日期"
          type="date"
          value={form.date}
          onChange={(event) => setForm({ ...form, date: event.target.value })}
        />
        {form.kind === 'dividend' ? (
          <input
            aria-label="股利金額"
            inputMode="decimal"
            placeholder="股利金額"
            value={form.amount}
            onChange={(event) =>
              setForm({ ...form, amount: event.target.value })
            }
          />
        ) : (
          <input
            ref={quantityRef}
            aria-label={form.kind === 'split' ? '拆股比例' : '數量'}
            inputMode="decimal"
            placeholder={form.kind === 'split' ? '比例（1 拆 2 填 2）' : '股數'}
            value={form.quantity}
            onChange={(event) =>
              setForm({ ...form, quantity: event.target.value })
            }
          />
        )}
        {(form.kind === 'buy' || form.kind === 'sell') && (
          <>
            <input
              aria-label="成交價"
              inputMode="decimal"
              placeholder="成交價"
              value={form.price}
              onChange={(event) =>
                setForm({ ...form, price: event.target.value })
              }
            />
            <input
              aria-label="手續費"
              inputMode="decimal"
              placeholder="手續費＋稅"
              value={form.fee}
              onChange={(event) =>
                setForm({ ...form, fee: event.target.value })
              }
            />
          </>
        )}
        <button type="submit" className="fin-primary">
          <Plus size={15} aria-hidden="true" /> 記錄
        </button>
      </form>
      {held.length > 0 && (
        <PortfolioSections
          call={call}
          version={version + local}
          onError={onError}
          accountId={accountId}
          holdings={held}
          accountName={name}
        />
      )}
      <h2>投資紀錄</h2>
      {data?.trades.length ? (
        <ul className="fin-account-rows">
          {data.trades.map((row) => (
            <li key={row.id}>
              <span className="fin-account-main">
                <span>
                  <strong>
                    {TRADE_LABELS[row.kind]} {row.symbol} {row.name}
                  </strong>
                  <small>
                    {row.date} · {name(row.accountId)}
                    {row.kind === 'buy' || row.kind === 'sell'
                      ? ` · ${row.quantity} @ ${row.price}${row.fee ? ` · 費用 ${amountText(row.fee, overview.accounts.find((a) => a.id === row.accountId)?.currency ?? 'TWD')}` : ''}`
                      : row.kind === 'split'
                        ? ` · 1 拆 ${row.quantity}`
                        : ''}
                  </small>
                </span>
                {row.amount > 0 && (
                  <span>
                    {money(
                      row.amount,
                      overview.accounts.find((a) => a.id === row.accountId)
                        ?.currency ?? 'TWD'
                    )}
                  </span>
                )}
              </span>
              <button
                type="button"
                className="fin-danger"
                aria-label={`刪除投資紀錄 ${row.symbol} ${row.date}`}
                onClick={async () => {
                  if (
                    await ask(
                      `刪除這筆${TRADE_LABELS[row.kind]}？對應的現金交易也會一起刪除。`,
                      '刪除',
                      true
                    )
                  )
                    void act(
                      '/trades/delete',
                      { id: row.id },
                      '已刪除投資紀錄'
                    );
                }}
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="fin-muted">還沒有投資紀錄。</p>
      )}
    </div>
  );
}
