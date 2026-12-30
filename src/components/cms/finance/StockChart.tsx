import { useState } from 'react';
import { axisDate, type Candle, priceTicks } from './stock-sheet';

const WIDTH = 300;
const HEIGHT = 160;

const price = (value: number) =>
  value.toLocaleString('zh-TW', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/**
 * A stock's price over a range, as a line of closes or candlesticks, with
 * price gridlines on the right and dates below, like Stocks. Touch, drag or
 * arrow keys pick a day; its date and figures show above the chart.
 */
export function StockChart({
  list,
  kind,
  unit,
  up,
}: {
  list: Candle[];
  kind: 'line' | 'candle';
  unit: 'day' | 'week' | 'month';
  up: boolean;
}) {
  const [picked, setPicked] = useState<number>();
  if (list.length < 2) return null;
  const top = Math.max(...list.map((item) => item.high));
  const bottom = Math.min(...list.map((item) => item.low));
  const span = top - bottom || 1;
  const y = (value: number) => ((top - value) / span) * HEIGHT;
  const step = WIDTH / list.length;
  const x = (i: number) => i * step + step / 2;
  const body = Math.max(1, step * 0.6);
  const ticks = priceTicks(bottom, top);
  const index = picked ?? list.length - 1;
  const item = list[index];
  const dates = [0, Math.floor((list.length - 1) / 2), list.length - 1];
  const pick = (clientX: number, box: DOMRect) =>
    setPicked(
      Math.min(
        list.length - 1,
        Math.max(
          0,
          Math.floor(((clientX - box.left) / box.width) * list.length)
        )
      )
    );
  return (
    <figure className="fin-chart">
      <figcaption className="fin-chart-readout" aria-live="polite">
        <span>{item.date.replaceAll('-', '/')}</span>
        {kind === 'candle' ? (
          <>
            <span>開 {price(item.open)}</span>
            <span>高 {price(item.high)}</span>
            <span>低 {price(item.low)}</span>
            <span>收 {price(item.close)}</span>
          </>
        ) : (
          <span>收 {price(item.close)}</span>
        )}
      </figcaption>
      <div
        className="fin-chart-plot"
        role="slider"
        tabIndex={0}
        aria-label="選擇日期"
        aria-valuemin={0}
        aria-valuemax={list.length - 1}
        aria-valuenow={index}
        aria-valuetext={`${item.date} 收 ${price(item.close)}`}
        onPointerDown={(event) =>
          pick(event.clientX, event.currentTarget.getBoundingClientRect())
        }
        onPointerMove={(event) => {
          if (event.pointerType !== 'mouse' && !event.buttons) return;
          pick(event.clientX, event.currentTarget.getBoundingClientRect());
        }}
        onPointerLeave={() => setPicked(undefined)}
        onPointerUp={(event) => {
          if (event.pointerType !== 'mouse') setPicked(undefined);
        }}
        onBlur={() => setPicked(undefined)}
        onContextMenu={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
          if (!move) return;
          event.preventDefault();
          setPicked(Math.min(list.length - 1, Math.max(0, index + move)));
        }}
      >
        <svg
          className={`fin-stock-chart ${kind === 'candle' ? 'fin-candles' : up ? 'fin-line-up' : 'fin-line-down'}`}
          viewBox={`0 -2 ${WIDTH} ${HEIGHT + 4}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {ticks.map((tick) => (
            <line
              key={tick}
              className="fin-chart-grid"
              x1={0}
              x2={WIDTH}
              y1={y(tick)}
              y2={y(tick)}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {kind === 'line' ? (
            <polyline
              points={list.map((c, i) => `${x(i)},${y(c.close)}`).join(' ')}
              fill="none"
              vectorEffect="non-scaling-stroke"
            />
          ) : (
            list.map((c, i) => (
              <g
                key={c.date}
                className={
                  c.close >= c.open ? 'fin-candle-up' : 'fin-candle-down'
                }
              >
                <line
                  x1={x(i)}
                  x2={x(i)}
                  y1={y(c.high)}
                  y2={y(c.low)}
                  vectorEffect="non-scaling-stroke"
                />
                <rect
                  x={x(i) - body / 2}
                  width={body}
                  y={y(Math.max(c.open, c.close))}
                  height={Math.max(0.8, Math.abs(y(c.open) - y(c.close)))}
                />
              </g>
            ))
          )}
          {picked !== undefined && (
            <line
              className="fin-chart-cursor"
              x1={x(index)}
              x2={x(index)}
              y1={-2}
              y2={HEIGHT + 2}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
      </div>
      <div className="fin-chart-prices" aria-hidden="true">
        {ticks.map((tick) => (
          <span key={tick} style={{ top: `${(y(tick) / HEIGHT) * 100}%` }}>
            {price(tick)}
          </span>
        ))}
      </div>
      <div className="fin-chart-dates" aria-hidden="true">
        {dates.map((i) => (
          <span key={i} style={{ left: `${(x(i) / WIDTH) * 100}%` }}>
            {axisDate(list[i].date, unit)}
          </span>
        ))}
      </div>
    </figure>
  );
}
