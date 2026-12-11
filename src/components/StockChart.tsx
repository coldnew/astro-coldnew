import { parseStockPrices, stockSummary } from '../lib/stock-chart';

type Props = {
  symbol?: string;
  name?: string;
  provider?: string;
  asOf?: string;
  prices?: string;
  caption?: string;
};

const SOURCES: Record<string, string> = {
  TWSE: '臺灣證券交易所',
  TPEx: '證券櫃檯買賣中心',
};
const price = (value: number) =>
  value.toLocaleString('zh-TW', { maximumFractionDigits: 2 });

/**
 * A stock's closing prices, stored in the page when it was written: public
 * market data only, rendered statically.
 */
export function StockChart({
  symbol = '',
  name = '',
  provider = 'TWSE',
  asOf = '',
  prices = '',
  caption = '',
}: Props) {
  const points = parseStockPrices(prices);
  const summary = stockSummary(points);
  const title = [symbol, name].filter(Boolean).join(' ');
  if (!summary)
    return (
      <figure className="stock-chart stock-chart-empty">
        <figcaption>{title || '股價走勢'}：沒有價格資料。</figcaption>
      </figure>
    );
  const width = 600;
  const height = 180;
  const range = summary.high - summary.low || 1;
  const x = (i: number) =>
    points.length === 1 ? width / 2 : (i / (points.length - 1)) * width;
  const y = (close: number) =>
    height - ((close - summary.low) / range) * height;
  const line = points
    .map((p, i) => `${x(i).toFixed(1)},${y(p.close).toFixed(1)}`)
    .join(' ');
  const up = summary.change >= 0;
  const period = `${summary.first.date} – ${summary.last.date}`;
  return (
    <figure className="stock-chart" aria-label={`${title} 股價走勢`}>
      <div className="stock-chart-head">
        <strong>{title}</strong>
        <span className="stock-chart-close">{price(summary.last.close)}</span>
        <span className={up ? 'stock-chart-up' : 'stock-chart-down'}>
          {up ? '+' : ''}
          {price(summary.change)}（{up ? '+' : ''}
          {summary.percent.toFixed(2)}%）
        </span>
      </div>
      <svg
        viewBox={`-4 -6 ${width + 8} ${height + 12}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${title} 收盤價：${summary.first.date} ${price(summary.first.close)}，${summary.last.date} ${price(summary.last.close)}；期間最高 ${price(summary.high)}，最低 ${price(summary.low)}`}
      >
        <polyline
          className={up ? 'stock-chart-up' : 'stock-chart-down'}
          points={line}
        />
      </svg>
      <dl className="stock-chart-stats">
        <div>
          <dt>期間</dt>
          <dd>{period}</dd>
        </div>
        <div>
          <dt>最高</dt>
          <dd>{price(summary.high)}</dd>
        </div>
        <div>
          <dt>最低</dt>
          <dd>{price(summary.low)}</dd>
        </div>
      </dl>
      <figcaption>
        {caption && <span>{caption}</span>}
        <small>
          收盤價，資料來源：{SOURCES[provider] ?? provider}，截至{' '}
          {asOf || summary.last.date}。僅供參考，非投資建議。
        </small>
      </figcaption>
    </figure>
  );
}
