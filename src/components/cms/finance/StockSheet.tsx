import { ChevronLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { dayText, money } from '../finance-app-model';
import type { Shared } from './finance-types';
import { Line } from './InvestmentAccount';
import { type Holding, TRADE_LABELS, type Trade } from './InvestmentsTab';
import { RANGES, type Range, signedPercent } from './investment-account';
import { StockLogo } from './StockLogo';
import {
  type Candle,
  candles,
  candleUnit,
  dayFigures,
  holdingFlows,
  type PriceRow,
  periodFlows,
  rangeStart,
  xirr,
} from './stock-sheet';
import { message } from './use-finance';

const WIDTH = 300;
const HEIGHT = 160;

/** Candlesticks: a wick from low to high and a body from open to close. */
function Candles({ list }: { list: Candle[] }) {
  if (list.length < 2) return null;
  const top = Math.max(...list.map((item) => item.high));
  const bottom = Math.min(...list.map((item) => item.low));
  const span = top - bottom || 1;
  const y = (value: number) => ((top - value) / span) * HEIGHT;
  const step = WIDTH / list.length;
  const body = Math.max(1, step * 0.6);
  return (
    <svg
      className="fin-stock-chart fin-candles"
      viewBox={`0 -2 ${WIDTH} ${HEIGHT + 4}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {list.map((item, i) => {
        const x = i * step + step / 2;
        const up = item.close >= item.open;
        return (
          <g
            key={item.date}
            className={up ? 'fin-candle-up' : 'fin-candle-down'}
          >
            <line
              x1={x}
              x2={x}
              y1={y(item.high)}
              y2={y(item.low)}
              vectorEffect="non-scaling-stroke"
            />
            <rect
              x={x - body / 2}
              width={body}
              y={y(Math.max(item.open, item.close))}
              height={Math.max(0.8, Math.abs(y(item.open) - y(item.close)))}
            />
          </g>
        );
      })}
    </svg>
  );
}

const number = (value: number | null, digits = 2) =>
  value === null
    ? '—'
    : value.toLocaleString('zh-TW', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });

/**
 * One holding like a broker app's stock page: its price and change over a
 * range as a line or candlesticks, the latest day's figures, what the
 * holding has earned, and its trades. Prices are the stored closes.
 */
export function StockSheet({
  call,
  onError,
  version,
  workspace,
  holding,
  trades,
  accountName,
  onBack,
  onTrade,
  watching = false,
}: Pick<Shared, 'call' | 'onError' | 'version' | 'workspace'> & {
  holding: Holding;
  /** A watched symbol you don't hold: prices only, no trades or returns. */
  watching?: boolean;
  trades: Trade[];
  accountName: string;
  onBack: () => void;
  onTrade: (kind: 'buy' | 'sell', price: string) => void;
}) {
  const [range, setRange] = useState<Range>('3m');
  const [chart, setChart] = useState<'line' | 'candle'>('candle');
  const [view, setView] = useState<'overview' | 'trades'>('overview');
  const [rows, setRows] = useState<PriceRow[]>([]);
  // IRR's period: the whole holding, or the last 1, 2 or 5 years.
  const [irrRange, setIrrRange] = useState<'all' | '1y' | '2y' | '5y'>('all');
  const today = dayText(new Date());
  const start = rangeStart(range, today);
  const irrStart = irrRange === 'all' ? '' : rangeStart(irrRange, today);
  const yearAgo = [rangeStart('1y', today), start, irrStart]
    .filter(Boolean)
    .sort()[0];
  // biome-ignore lint/correctness/useExhaustiveDependencies: reload on version
  useEffect(() => {
    let live = true;
    call<{ prices: Record<string, PriceRow[]> }>(
      '/investments/prices',
      undefined,
      {
        symbols: holding.symbol,
        limit: '2000',
        from: yearAgo,
      }
    )
      .then((result) => live && setRows(result.prices[holding.symbol] ?? []))
      .catch((reason) => live && onError(message(reason)));
    return () => {
      live = false;
    };
  }, [holding.symbol, start, yearAgo, version]);
  const shown = rows.filter((row) => row.date >= start);
  const day = dayFigures(rows);
  const first = Number(shown[0]?.price ?? 0);
  const last = Number(shown.at(-1)?.price ?? 0);
  const change = last - first;
  const up = change >= 0;
  const currency = holding.currency;
  const quantity = Number(holding.quantity);
  const earned = holding.unrealized + holding.realized + holding.dividends;
  const rangeLabel = RANGES.find(([key]) => key === range)?.[1] ?? '';
  const irr =
    holding.price === null
      ? null
      : (() => {
          const flows = irrStart
            ? periodFlows(
                trades,
                rows,
                holding.value,
                today,
                irrStart,
                10 ** (currency === 'JPY' ? 0 : 2)
              )
            : holdingFlows(trades, holding.value, today);
          return flows && xirr(flows);
        })();
  return (
    <div className="fin-broker fin-stock">
      <button type="button" className="fin-broker-back" onClick={onBack}>
        <ChevronLeft size={18} aria-hidden="true" /> {accountName}
      </button>
      {!watching && (
        <div className="fin-segmented fin-broker-views" role="tablist">
          {(
            [
              ['overview', '概覽'],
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
      )}
      <header className="fin-broker-head">
        <StockLogo
          workspace={workspace}
          symbol={holding.symbol}
          className="fin-holding-icon fin-stock-icon"
        />
        <div>
          <h2>{holding.symbol}</h2>
          {holding.name && <p className="fin-muted">{holding.name}</p>}
          <strong className="fin-broker-total">
            {holding.price === null
              ? '尚無價格'
              : `${currency} ${number(Number(holding.price))}`}
          </strong>
        </div>
      </header>
      {view === 'overview' ? (
        <>
          {shown.length > 1 && (
            <p className={`fin-broker-change ${up ? 'fin-in' : 'fin-out'}`}>
              <span aria-hidden="true">{up ? '▲' : '▼'}</span>{' '}
              {number(Math.abs(change))}
              {first ? `（${signedPercent(change / first, 2)}）` : ''}
              <span className="fin-muted"> · {rangeLabel}</span>
            </p>
          )}
          {chart === 'line' ? (
            <Line
              className={`fin-stock-chart ${up ? 'fin-line-up' : 'fin-line-down'}`}
              values={shown.map((row) => Number(row.price))}
              width={WIDTH}
              height={HEIGHT}
            />
          ) : (
            <Candles list={candles(shown, candleUnit(range))} />
          )}
          {shown.length < 2 && (
            <p className="fin-muted">
              這段期間的價格不足；到帳戶頁「補齊歷史價格」。
            </p>
          )}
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
            <div className="fin-segmented" role="radiogroup" aria-label="圖表">
              {(
                [
                  ['line', '線'],
                  ['candle', 'K線'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={chart === key}
                  onClick={() => setChart(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {!watching && (
            <div className="fin-stock-actions">
              <button
                type="button"
                onClick={() => onTrade('buy', holding.price ?? '')}
              >
                買入
              </button>
              <button
                type="button"
                disabled={!(quantity > 0)}
                onClick={() => onTrade('sell', holding.price ?? '')}
              >
                賣出
              </button>
            </div>
          )}
          {day && (
            <section aria-label="今日表現">
              <h3>
                今日表現<small>{day.date}</small>
              </h3>
              <dl className="fin-stock-figures">
                <div>
                  <dt>開盤</dt>
                  <dd>{number(day.open)}</dd>
                </div>
                <div>
                  <dt>成交量</dt>
                  <dd>{number(day.volume, 0)}</dd>
                </div>
                <div>
                  <dt>最高</dt>
                  <dd>{number(day.high)}</dd>
                </div>
                <div>
                  <dt>平均成交量</dt>
                  <dd>{number(day.averageVolume, 0)}</dd>
                </div>
                <div>
                  <dt>最低</dt>
                  <dd>{number(day.low)}</dd>
                </div>
                <div>
                  <dt>52 週高點</dt>
                  <dd>{number(day.high52)}</dd>
                </div>
                <div>
                  <dt>收盤</dt>
                  <dd>
                    {number(day.close)}
                    {day.ratio !== null && (
                      <small className={day.ratio >= 0 ? 'fin-in' : 'fin-out'}>
                        {' '}
                        {signedPercent(day.ratio, 2)}
                      </small>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>52 週低點</dt>
                  <dd>{number(day.low52)}</dd>
                </div>
              </dl>
            </section>
          )}
          {!watching && (
            <section aria-label="統計">
              <h3>統計</h3>
              <dl className="fin-stock-stats">
                {holding.price !== null && (
                  <div>
                    <dt>
                      <abbr title="內部報酬率：依每筆買入、賣出、股利的日期與金額，加上今天的市值，換算成年化報酬率；選近幾年時，以期初持股按當天收盤價視為買入">
                        IRR
                      </abbr>
                      <small> 年化 · </small>
                      <select
                        aria-label="IRR 期間"
                        value={irrRange}
                        onChange={(event) =>
                          setIrrRange(event.target.value as typeof irrRange)
                        }
                      >
                        <option value="all">全部期間</option>
                        <option value="1y">近 1 年</option>
                        <option value="2y">近 2 年</option>
                        <option value="5y">近 5 年</option>
                      </select>
                    </dt>
                    <dd
                      className={
                        irr === null
                          ? 'fin-muted'
                          : irr >= 0
                            ? 'fin-in'
                            : 'fin-out'
                      }
                    >
                      {irr === null
                        ? '價格不足'
                        : `${irr >= 0 ? '▲' : '▼'} ${signedPercent(irr, 2)}`}
                    </dd>
                  </div>
                )}
                <div>
                  <dt>持有股數</dt>
                  <dd>{quantity.toLocaleString()} 股</dd>
                </div>
                <div>
                  <dt>平均成本</dt>
                  <dd>{number(Number(holding.average))}</dd>
                </div>
                <div>
                  <dt>市值</dt>
                  <dd>{money(holding.value, currency)}</dd>
                </div>
                {day?.change != null && quantity > 0 && (
                  <div>
                    <dt>今天的損益</dt>
                    <dd className={day.change >= 0 ? 'fin-in' : 'fin-out'}>
                      {money(Math.round(day.change * quantity * 100), currency)}
                    </dd>
                  </div>
                )}
                <div>
                  <dt>未實現損益</dt>
                  <dd
                    className={holding.unrealized >= 0 ? 'fin-in' : 'fin-out'}
                  >
                    {money(holding.unrealized, currency)}
                  </dd>
                </div>
                <div>
                  <dt>已實現損益＋股利</dt>
                  <dd>
                    {money(holding.realized + holding.dividends, currency)}
                  </dd>
                </div>
                <div>
                  <dt>總收益</dt>
                  <dd className={earned >= 0 ? 'fin-in' : 'fin-out'}>
                    {money(earned, currency)}
                    {holding.cost > 0 &&
                      ` (${signedPercent(earned / holding.cost, 2)})`}
                  </dd>
                </div>
              </dl>
            </section>
          )}
        </>
      ) : (
        <ul className="fin-broker-trades" aria-label={`${holding.symbol} 交易`}>
          {trades.map((trade) => (
            <li key={trade.id}>
              <span>
                <strong>{TRADE_LABELS[trade.kind]}</strong>
                <small>
                  {trade.date}
                  {trade.kind === 'buy' || trade.kind === 'sell'
                    ? ` · ${Number(trade.quantity).toLocaleString()} 股 @ ${number(Number(trade.price))}`
                    : trade.kind === 'split'
                      ? ` · 1 拆 ${trade.quantity}`
                      : ''}
                </small>
              </span>
              {trade.kind !== 'split' && (
                <span
                  className={
                    trade.kind === 'sell' || trade.kind === 'dividend'
                      ? 'fin-in'
                      : ''
                  }
                >
                  {money(Math.abs(trade.amount), currency)}
                </span>
              )}
            </li>
          ))}
          {!trades.length && <li className="fin-muted">還沒有這檔的交易</li>}
        </ul>
      )}
    </div>
  );
}
