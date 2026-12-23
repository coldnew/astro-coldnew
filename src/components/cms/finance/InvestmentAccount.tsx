import { ChevronLeft } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { dayText, money } from '../finance-app-model';
import { monogram } from './account-list';
import type { Shared } from './finance-types';
import { type Holding, TRADE_LABELS, type Trade } from './InvestmentsTab';
import {
  type AccountPoint,
  accountSeries,
  dailyChange,
  heldNow,
  linePoints,
  monthBest,
  type PriceHistory,
  RANGES,
  type Range,
  seriesChange,
  signedPercent,
} from './investment-account';
import { StockLogo } from './StockLogo';
import { StockSheet } from './StockSheet';
import { message } from './use-finance';

/** A trade to start in 投資's form, from a stock page's 買入 or 賣出. */
export type TradeDraft = {
  kind: 'buy' | 'sell';
  accountId: string;
  symbol: string;
  name: string;
  price: string;
};

/** A small line with no axes: the account chart and each holding's prices. */
export function Line({
  values,
  width,
  height,
  className,
}: {
  values: number[];
  width: number;
  height: number;
  className?: string;
}) {
  if (values.length < 2) return null;
  return (
    <svg
      className={className}
      viewBox={`-2 -2 ${width + 4} ${height + 4}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <polyline
        points={linePoints(values, width, height)}
        fill="none"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/**
 * FIN-UX04: one investment account like a broker app: its value and the
 * change over a range, a chart, summary cards and the holdings, or its
 * trades. Numbers come from the ledger; prices from the synced closes.
 */
export function InvestmentAccount({
  overview,
  call,
  workspace,
  onError,
  onSaved,
  version,
  accountId,
  onBack,
  onTrade,
  initialStock = '',
}: Shared & {
  accountId: string;
  onBack: () => void;
  onTrade: (draft: TradeDraft) => void;
  /** A holding to open straight away (from 投資's table). */
  initialStock?: string;
}) {
  const [stock, setStock] = useState(initialStock);
  const account = overview.accounts.find((item) => item.id === accountId);
  const [range, setRange] = useState<Range>('1y');
  const [percentMode, setPercentMode] = useState(false);
  const [view, setView] = useState<'portfolio' | 'trades'>('portfolio');
  const [data, setData] = useState<{ holdings: Holding[]; trades: Trade[] }>();
  const [points, setPoints] = useState<AccountPoint[]>([]);
  const [prices, setPrices] = useState<PriceHistory>({});
  const [filling, setFilling] = useState('');
  // Past closes come a dozen months at a time; keep asking until done.
  const fillHistory = async () => {
    let total = 0;
    setFilling('補齊歷史價格中…');
    try {
      for (;;) {
        const result = await call<{
          saved: number;
          remaining: number;
          error?: string;
        }>('/prices/backfill', {});
        total += result.saved;
        if (result.error) onError(result.error);
        if (!result.remaining || !result.saved) break;
        setFilling(`已補 ${total} 筆，還差約 ${result.remaining} 個月…`);
      }
      onSaved(total ? `已補齊 ${total} 筆歷史收盤價` : '歷史價格已是最新');
    } catch (reason) {
      onError(message(reason));
    } finally {
      setFilling('');
    }
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: reload on version
  useEffect(() => {
    let live = true;
    call<{ holdings: Holding[]; trades: Trade[] }>('/investments', undefined, {
      accountId,
    })
      .then(async (result) => {
        if (!live) return;
        setData(result);
        const symbols = heldNow(result.holdings).map((item) => item.symbol);
        if (!symbols.length) return setPrices({});
        const history = await call<{ prices: PriceHistory }>(
          '/investments/prices',
          undefined,
          { symbols: symbols.join(','), limit: '40' }
        );
        if (live) setPrices(history.prices);
      })
      .catch((reason) => live && onError(message(reason)));
    return () => {
      live = false;
    };
  }, [accountId, version]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: reload on version
  useEffect(() => {
    let live = true;
    call<{ points: AccountPoint[] }>('/investments/performance', undefined, {
      accountId,
      range,
    })
      .then((result) => live && setPoints(result.points))
      .catch((reason) => live && onError(message(reason)));
    return () => {
      live = false;
    };
  }, [accountId, range, version]);
  const held = useMemo(() => heldNow(data?.holdings ?? []), [data]);
  if (!account) return null;
  const open = held.find((item) => item.symbol === stock);
  if (open)
    return (
      <StockSheet
        call={call}
        onError={onError}
        version={version}
        workspace={workspace}
        holding={open}
        trades={(data?.trades ?? []).filter(
          (trade) => trade.symbol === open.symbol
        )}
        accountName={account.name}
        onBack={() => setStock('')}
        onTrade={(kind, price) =>
          onTrade({
            kind,
            accountId,
            symbol: open.symbol,
            name: open.name,
            price,
          })
        }
      />
    );
  const currency = account.currency;
  const total = account.balance + (account.invested ?? 0);
  const series = accountSeries(points, currency);
  const change = seriesChange(series);
  const rangeLabel = RANGES.find(([key]) => key === range)?.[1] ?? '';
  const best = monthBest(held, prices, dayText(new Date()));
  const largest = held[0];
  const updated = held
    .map((item) => item.priceDate)
    .filter(Boolean)
    .sort()
    .at(-1);
  const share = (part: number) =>
    total > 0 ? Math.max(0, Math.min(1, part / total)) : 0;
  const up = change.amount >= 0;
  return (
    <div className="fin-broker">
      <button type="button" className="fin-broker-back" onClick={onBack}>
        <ChevronLeft size={18} aria-hidden="true" /> 帳戶
      </button>
      <header className="fin-broker-head">
        <span className="fin-account-icon" aria-hidden="true">
          {monogram(account.name)}
        </span>
        <div>
          <h2>{account.name}</h2>
          <strong className="fin-broker-total">{money(total, currency)}</strong>
        </div>
      </header>
      {series.length > 1 && (
        <p className={`fin-broker-change ${up ? 'fin-in' : 'fin-out'}`}>
          <span aria-hidden="true">{up ? '▲' : '▼'}</span>{' '}
          {percentMode && change.ratio !== null
            ? signedPercent(change.ratio, 2)
            : `${money(Math.abs(change.amount), currency)}${
                change.ratio === null
                  ? ''
                  : `（${signedPercent(change.ratio, 2)}）`
              }`}
          <span className="fin-muted"> · {rangeLabel}</span>
        </p>
      )}
      <Line
        className={`fin-broker-chart ${up ? 'fin-line-up' : 'fin-line-down'}`}
        values={
          percentMode && series[0]
            ? series.map((value) => value / series[0] - 1)
            : series
        }
        width={300}
        height={120}
      />
      <div className="fin-broker-controls">
        <div className="fin-segmented" role="radiogroup" aria-label="期間">
          {RANGES.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={range === key}
              onClick={() => setRange(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="fin-segmented" role="radiogroup" aria-label="顯示">
          {(
            [
              [false, '$'],
              [true, '%'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={label}
              type="button"
              role="radio"
              aria-checked={percentMode === mode}
              aria-label={mode ? '百分比' : '金額'}
              onClick={() => setPercentMode(mode)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="fin-segmented fin-broker-views" role="tablist">
        {(
          [
            ['portfolio', '投資組合'],
            ['trades', '交易'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={view === key}
            onClick={() => setView(key)}
          >
            {label}
          </button>
        ))}
      </div>
      {view === 'portfolio' ? (
        <>
          <ul className="fin-broker-cards" aria-label="摘要">
            <li>
              <span>現金</span>
              <strong>{money(account.balance, currency)}</strong>
              <small>{Math.round(share(account.balance) * 100)}%</small>
              <meter min={0} max={1} value={share(account.balance)} />
            </li>
            {best && (
              <li>
                <span>本月最佳</span>
                <strong className={best.ratio >= 0 ? 'fin-in' : 'fin-out'}>
                  {best.symbol} {signedPercent(best.ratio)}
                </strong>
              </li>
            )}
            {largest && (
              <li>
                <span>最大持倉</span>
                <strong>{largest.symbol}</strong>
                <small>{Math.round(share(largest.value) * 100)}%</small>
                <meter min={0} max={1} value={share(largest.value)} />
              </li>
            )}
          </ul>
          <p className="fin-muted fin-broker-updated">
            {updated && <>最後更新的市場價值：{updated} 收盤 · </>}
            <button
              type="button"
              className="fin-link-button"
              disabled={Boolean(filling) || !data?.trades.length}
              onClick={fillHistory}
            >
              {filling || '補齊歷史價格'}
            </button>
          </p>
          <section aria-label="持股">
            <h3>
              持股
              <small>
                {money(
                  held.reduce((sum, item) => sum + item.value, 0),
                  currency
                )}
              </small>
            </h3>
            {held.length ? (
              <ul className="fin-holdings">
                {held.map((item) => {
                  const history = prices[item.symbol] ?? [];
                  const day = dailyChange(history);
                  return (
                    <li key={item.symbol}>
                      <button
                        type="button"
                        className="fin-holding-row"
                        aria-label={`${item.symbol} ${item.name}`.trim()}
                        onClick={() => {
                          setStock(item.symbol);
                          window.scrollTo(0, 0);
                        }}
                      >
                        <StockLogo
                          workspace={workspace}
                          symbol={item.symbol}
                          className="fin-holding-icon"
                        />
                        <span className="fin-holding-name">
                          <strong>{item.symbol}</strong>
                          <small>
                            {Number(item.quantity).toLocaleString()} 股
                            {item.name ? ` · ${item.name}` : ''}
                          </small>
                        </span>
                        <Line
                          className={`fin-holding-spark ${
                            (day ?? 0) >= 0 ? 'fin-line-up' : 'fin-line-down'
                          }`}
                          values={history.map((row) => Number(row.price))}
                          width={60}
                          height={24}
                        />
                        <span className="fin-holding-value">
                          <span>
                            {item.price === null
                              ? '尚無價格'
                              : money(item.value, currency)}
                          </span>
                          {day !== null && (
                            <span
                              className={`fin-gain ${day >= 0 ? 'fin-gain-up' : 'fin-gain-down'}`}
                            >
                              <span className="fin-visually-hidden">今日</span>
                              {signedPercent(day, 2)}
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="fin-muted">
                這個帳戶還沒有持股；到「投資」記錄買入。
              </p>
            )}
          </section>
        </>
      ) : (
        <ul className="fin-broker-trades" aria-label="投資紀錄">
          {(data?.trades ?? []).map((trade) => (
            <li key={trade.id}>
              <span>
                <strong>
                  {TRADE_LABELS[trade.kind]} {trade.symbol}
                </strong>
                <small>
                  {trade.date}
                  {trade.kind === 'buy' || trade.kind === 'sell'
                    ? ` · ${trade.quantity} @ ${trade.price}`
                    : ''}
                </small>
              </span>
              <span
                className={
                  trade.kind === 'sell' || trade.kind === 'dividend'
                    ? 'fin-in'
                    : ''
                }
              >
                {trade.kind === 'split'
                  ? `1 拆 ${trade.quantity}`
                  : money(Math.abs(trade.amount), currency)}
              </span>
            </li>
          ))}
          {!data?.trades.length && (
            <li className="fin-muted">還沒有投資紀錄</li>
          )}
        </ul>
      )}
    </div>
  );
}
