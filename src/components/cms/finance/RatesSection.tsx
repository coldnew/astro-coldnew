import { useEffect, useState } from 'react';
import { CURRENCY_LIST } from '../../../../scripts/finance/finance-currencies.mjs';
import type { Shared } from './finance-types';
import { message } from './use-finance';

type RateRow = {
  base: string;
  currency: string;
  date: string;
  rate: string;
  source: string;
};
/** The base currency, and rates for the other currencies accounts use. */
export function RatesSection({
  overview,
  call,
  onSaved,
  onError,
}: Pick<Shared, 'overview' | 'call' | 'onSaved' | 'onError'>) {
  const base = overview.baseCurrency;
  const used = [
    ...new Set(overview.accounts.map((item) => item.currency)),
  ].filter((code) => code !== base);
  const [rows, setRows] = useState<RateRow[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [local, setLocal] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: local and base mean reload
  useEffect(() => {
    call<{ rates: RateRow[] }>('/rates')
      .then((data) => setRows(data.rates))
      .catch((reason) => onError(message(reason)));
  }, [call, local, base]);
  const run = async (
    route: string,
    payload: Record<string, unknown>,
    text: string
  ) => {
    try {
      await call(route, payload);
      setLocal((n) => n + 1);
      onSaved(text);
    } catch (reason) {
      onError(message(reason));
    }
  };
  return (
    <section className="fin-rates" aria-label="主幣別與匯率">
      <h2>主幣別與匯率</h2>
      <p className="fin-muted">
        合計淨資產以主幣別計算。匯率表示 1 單位外幣等於多少{base}。
      </p>
      <label className="fin-check">
        主幣別
        <select
          aria-label="主幣別"
          value={base}
          onChange={(event) =>
            void run(
              '/settings',
              { baseCurrency: event.target.value },
              `主幣別改為 ${event.target.value}`
            )
          }
        >
          {CURRENCY_LIST.map(([code, , name]) => (
            <option key={code} value={code}>
              {code} {name}
            </option>
          ))}
        </select>
      </label>
      {used.length > 0 ? (
        <>
          <ul className="fin-account-rows">
            {used.map((code) => {
              const latest = rows.find((row) => row.currency === code);
              return (
                <li key={code}>
                  <span className="fin-account-main">
                    <span>
                      <strong>
                        1 {code} ={' '}
                        {latest
                          ? Number(latest.rate).toLocaleString('zh-TW', {
                              // Significant digits, so tiny rates (1 VND) do not round to 0.
                              maximumSignificantDigits: 6,
                            })
                          : '—'}{' '}
                        {base}
                      </strong>
                      <small>
                        {latest
                          ? `${latest.date} · ${latest.source}`
                          : '尚未設定匯率，這個幣別不會計入合計'}
                      </small>
                    </span>
                  </span>
                  <input
                    aria-label={`${code} 匯率`}
                    inputMode="decimal"
                    placeholder="今日匯率"
                    value={draft[code] ?? ''}
                    onChange={(event) =>
                      setDraft({ ...draft, [code]: event.target.value })
                    }
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void run(
                        '/rates',
                        { currency: code, rate: draft[code] ?? '' },
                        `已設定 ${code} 匯率`
                      ).then(() => setDraft({ ...draft, [code]: '' }))
                    }
                  >
                    設定
                  </button>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            onClick={() =>
              void (async () => {
                try {
                  const result = await call<{ saved: number }>('/rates/fetch', {
                    currencies: used,
                  });
                  setLocal((n) => n + 1);
                  onSaved(`已取得 ${result.saved} 個幣別的今日匯率`);
                } catch (reason) {
                  onError(message(reason));
                }
              })()
            }
          >
            取得今日匯率
          </button>{' '}
          <small className="fin-muted">
            <a
              href="https://www.exchangerate-api.com"
              target="_blank"
              rel="noopener noreferrer"
            >
              Rates By Exchange Rate API
            </a>
            （每日更新，只傳送主幣別代碼）
          </small>
        </>
      ) : (
        <p className="fin-muted">帳戶都是{base}，不需要匯率。</p>
      )}
    </section>
  );
}
