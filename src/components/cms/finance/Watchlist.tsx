import { Plus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Shared } from './finance-types';
import type { Holding } from './InvestmentsTab';
import { signedPercent } from './investment-account';
import { StockLogo } from './StockLogo';
import type { PriceRow } from './stock-sheet';
import { message } from './use-finance';
import { type WatchItem, type WatchRow, watchRows } from './watch-rows';

const price = (value: number) =>
  value.toLocaleString('zh-TW', { maximumFractionDigits: 2 });

/** 自選股: every held or watched symbol with its last close and today's change. */
export function Watchlist({
  call,
  version,
  workspace,
  holdings,
  onSaved,
  onError,
  onShowStock,
  onShowWatch,
}: Pick<Shared, 'call' | 'version' | 'workspace' | 'onSaved' | 'onError'> & {
  holdings: Holding[];
  onShowStock?: (accountId: string, symbol: string) => void;
  /** Opens the price page of a watched symbol that isn't held. */
  onShowWatch?: (row: WatchRow) => void;
}) {
  const [watch, setWatch] = useState<WatchItem[]>([]);
  const [prices, setPrices] = useState<Record<string, PriceRow[]>>({});
  const [symbol, setSymbol] = useState('');
  const [local, setLocal] = useState(0);
  const symbols = [
    ...new Set([
      ...holdings.map((item) => item.symbol),
      ...watch.map((item) => item.symbol),
    ]),
  ]
    .slice(0, 100)
    .join(',');
  // biome-ignore lint/correctness/useExhaustiveDependencies: version and local mean reload
  useEffect(() => {
    let live = true;
    call<{ watchlist: WatchItem[] }>('/watchlist')
      .then((next) => live && setWatch(next.watchlist))
      .catch((reason) => live && onError(message(reason)));
    return () => {
      live = false;
    };
  }, [call, version, local]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: version means reload
  useEffect(() => {
    if (!symbols) return;
    let live = true;
    call<{ prices: Record<string, PriceRow[]> }>(
      '/investments/prices',
      undefined,
      {
        symbols,
        limit: '2',
      }
    )
      .then((next) => live && setPrices(next.prices))
      .catch((reason) => live && onError(message(reason)));
    return () => {
      live = false;
    };
  }, [call, symbols, version]);
  const save = async (payload: Record<string, unknown>, text: string) => {
    try {
      await call('/watchlist', payload);
      setLocal((n) => n + 1);
      onSaved(text);
      return true;
    } catch (reason) {
      onError(message(reason));
      return false;
    }
  };
  const rows = watchRows(watch, holdings, prices);
  return (
    <section className="fin-watch" aria-label="自選股">
      <h2>自選股</h2>
      {rows.length ? (
        <ul>
          {rows.map((row) => {
            const tone =
              row.change === null
                ? 'fin-muted'
                : row.change < 0
                  ? 'fin-out'
                  : 'fin-in';
            const body = (
              <>
                <StockLogo
                  workspace={workspace}
                  symbol={row.symbol}
                  className="fin-holding-icon"
                />
                <span className="fin-holding-name">
                  <strong>{row.symbol}</strong>
                  <small>{row.name || row.date}</small>
                </span>
                <span className="fin-watch-price">
                  <strong>{row.price === null ? '—' : price(row.price)}</strong>
                  <small className={tone}>
                    {row.change === null
                      ? row.date || '尚無行情'
                      : `${row.change >= 0 ? '+' : ''}${price(row.change)}${
                          row.ratio === null
                            ? ''
                            : ` (${signedPercent(row.ratio, 2)})`
                        }`}
                  </small>
                </span>
              </>
            );
            const holding = row.held;
            return (
              <li key={row.symbol} aria-label={`自選股 ${row.symbol}`}>
                {holding ? (
                  <button
                    type="button"
                    className="fin-watch-row"
                    aria-label={`查看 ${row.symbol} 行情`}
                    onClick={() => onShowStock?.(holding.accountId, row.symbol)}
                  >
                    {body}
                  </button>
                ) : (
                  <div className="fin-watch-item">
                    <button
                      type="button"
                      className="fin-watch-row"
                      aria-label={`查看 ${row.symbol} 行情`}
                      onClick={() => onShowWatch?.(row)}
                    >
                      {body}
                    </button>
                    <button
                      type="button"
                      className="fin-watch-remove"
                      aria-label={`移除 ${row.symbol}`}
                      onClick={() =>
                        void save(
                          { symbol: row.symbol, active: false },
                          `已從自選股移除 ${row.symbol}`
                        )
                      }
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="fin-muted">還沒有自選股。輸入台股或美股代號加入。</p>
      )}
      <form
        className="fin-watch-add"
        onSubmit={async (event) => {
          event.preventDefault();
          const value = symbol.trim().toUpperCase();
          if (
            value &&
            (await save(
              { symbol: value },
              `已加入自選股 ${value}；按「更新收盤價」取得行情`
            ))
          )
            setSymbol('');
        }}
      >
        <input
          aria-label="加入自選股代號"
          value={symbol}
          maxLength={10}
          autoCapitalize="characters"
          placeholder="代號，例如 2330 或 VT"
          onChange={(event) => setSymbol(event.target.value)}
        />
        <button type="submit" disabled={!symbol.trim()}>
          <Plus size={16} aria-hidden="true" /> 加入
        </button>
      </form>
    </section>
  );
}
