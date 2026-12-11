import { RefreshCw } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { formatStockPrices } from '../../lib/stock-chart';
import { StockChart } from '../StockChart';
import type { ComponentProps } from './component-registry';

const RANGES = [
  ['3', '3 個月'],
  ['6', '6 個月'],
  ['12', '1 年'],
  ['24', '2 年'],
] as const;

type History = {
  symbol: string;
  name: string;
  source: string;
  asOf: string;
  prices: [string, string][];
};

/**
 * Picks a listed (TWSE) or OTC (TPEx) stock and a period, fetches its public closes once and
 * stores them in the page, so the published post needs no network.
 */
export function StockChartBlock({
  props,
  update,
}: {
  props: ComponentProps;
  update: (next: Partial<ComponentProps>) => void;
}) {
  const value = (key: string) => String(props[key] ?? '');
  const [editing, setEditing] = useState(!value('prices'));
  const [symbol, setSymbol] = useState(value('symbol'));
  const [months, setMonths] = useState(value('months') || '6');
  const [caption, setCaption] = useState(value('caption'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = async (
    code: string,
    span: string,
    note: string,
    market = ''
  ) => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(
        `/api/cms/market/history?${new URLSearchParams({ symbol: code.trim(), months: span, ...(market ? { market } : {}) })}`,
        { cache: 'no-store' }
      );
      const data = (await response.json()) as History & { error?: string };
      if (!response.ok) throw new Error(data.error || '股價暫時無法取得');
      update({
        symbol: data.symbol,
        name: data.name,
        provider: data.source,
        asOf: data.asOf,
        months: span,
        caption: note.trim(),
        prices: formatStockPrices(data.prices),
      });
      setEditing(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };
  if (editing)
    return (
      <form
        className="cms-diagram-form"
        aria-label="股價走勢設定"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void load(symbol, months, caption);
        }}
      >
        <label>
          <span>上市或上櫃代號</span>
          <input
            value={symbol}
            placeholder="例如 2330、0050 或 6488"
            onChange={(event) => setSymbol(event.target.value.toUpperCase())}
          />
        </label>
        <label>
          <span>期間</span>
          <select
            value={months}
            onChange={(event) => setMonths(event.target.value)}
          >
            {RANGES.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>說明（選填）</span>
          <input
            value={caption}
            onChange={(event) => setCaption(event.target.value)}
          />
        </label>
        <p className="stock-chart-note">
          只會向臺灣證券交易所或證券櫃檯買賣中心查詢公開收盤價，並把結果存進這一頁；不會讀取你的帳本或持股。
        </p>
        {error && <p role="alert">{error}</p>}
        <div className="stock-chart-actions">
          <button type="submit" disabled={busy || !symbol.trim()}>
            {busy ? '取得中…' : '取得股價'}
          </button>
          {value('prices') && (
            <button type="button" onClick={() => setEditing(false)}>
              取消
            </button>
          )}
        </div>
      </form>
    );
  return (
    <div className="cms-stock-chart">
      <StockChart
        symbol={value('symbol')}
        name={value('name')}
        provider={value('provider')}
        asOf={value('asOf')}
        prices={value('prices')}
        caption={value('caption')}
      />
      {error && <p role="alert">{error}</p>}
      <div className="stock-chart-actions">
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void load(
              value('symbol'),
              value('months') || '6',
              value('caption'),
              value('provider')
            )
          }
        >
          <RefreshCw size={14} aria-hidden="true" />{' '}
          {busy ? '更新中…' : '更新到最新收盤'}
        </button>
        <button type="button" onClick={() => setEditing(true)}>
          編輯
        </button>
      </div>
    </div>
  );
}
