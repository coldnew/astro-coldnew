import { Pencil } from 'lucide-react';
import { useEffect, useState } from 'react';
import { money } from '../finance-app-model';
import { ask } from './ask';
import type { Shared } from './finance-types';
import { likelyDuplicates } from './payee-duplicates';
import { message } from './use-finance';

type Payee = {
  payee: string;
  uses: number;
  last: string;
  totals: { currency: string; expense: number; income: number }[];
};
const SHOWN = 50;

/** Payees with how much went to them; rename, or merge into another. */
export function PayeesSection({
  call,
  version,
  onSaved,
  onError,
}: Pick<Shared, 'call' | 'version' | 'onSaved' | 'onError'>) {
  const [payees, setPayees] = useState<Payee[]>([]);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState('');
  const [name, setName] = useState('');
  const [local, setLocal] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: version and local mean reload
  useEffect(() => {
    call<{ payees: Payee[] }>('/payees')
      .then((data) => setPayees(data.payees))
      .catch((reason) => onError(message(reason)));
  }, [call, version, local]);
  const query = search.trim().toLowerCase();
  const shown = payees.filter((item) =>
    item.payee.toLowerCase().includes(query)
  );
  const duplicates = likelyDuplicates(payees).slice(0, 5);
  const rename = async (from: string, to = name.trim()) => {
    if (!to || to === from) return setEditing('');
    const merging = payees.some((item) => item.payee === to);
    if (
      merging &&
      !(await ask(
        `把「${from}」合併到「${to}」？所有交易與排程都會改用「${to}」。`,
        '合併'
      ))
    )
      return;
    try {
      const result = await call<{ updated: number }>('/payees/rename', {
        from,
        to,
      });
      setEditing('');
      setLocal((n) => n + 1);
      onSaved(
        merging
          ? `已將「${from}」合併到「${to}」（${result.updated} 筆）`
          : `已將「${from}」改名為「${to}」（${result.updated} 筆）`
      );
    } catch (reason) {
      onError(message(reason));
    }
  };
  return (
    <section className="fin-payees-section" aria-label="付款對象">
      <h2>付款對象</h2>
      <p className="fin-muted">
        改名會套用到所有交易與排程；改成已有的名稱就會合併兩者。
      </p>
      {payees.length > 0 ? (
        <>
          {duplicates.length > 0 && (
            <ul className="fin-account-rows" aria-label="可能重複的付款對象">
              {duplicates.map(({ from, to }) => (
                <li key={from.payee}>
                  <span className="fin-account-main">
                    <span>
                      <strong>
                        「{from.payee}」→「{to.payee}」
                      </strong>
                      <small>
                        可能重複 · {from.uses} 筆會改成「{to.payee}」
                      </small>
                    </span>
                  </span>
                  <button
                    type="button"
                    aria-label={`把 ${from.payee} 合併到 ${to.payee}`}
                    onClick={() => void rename(from.payee, to.payee)}
                  >
                    合併
                  </button>
                </li>
              ))}
            </ul>
          )}
          <input
            className="fin-payee-search"
            type="search"
            aria-label="搜尋付款對象"
            placeholder={`搜尋 ${payees.length} 個付款對象`}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <ul className="fin-account-rows" aria-label="付款對象列表">
            {shown.slice(0, SHOWN).map((item) =>
              editing === item.payee ? (
                <li key={item.payee} className="fin-account-edit">
                  <input
                    aria-label={`「${item.payee}」的新名稱`}
                    list="fin-payee-names"
                    value={name}
                    // biome-ignore lint/a11y/noAutofocus: opened by the rename button
                    autoFocus
                    onChange={(event) => setName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') void rename(item.payee);
                      if (event.key === 'Escape') setEditing('');
                    }}
                  />
                  <button
                    type="button"
                    className="fin-primary"
                    onClick={() => void rename(item.payee)}
                  >
                    {payees.some(
                      (other) =>
                        other.payee === name.trim() &&
                        other.payee !== item.payee
                    )
                      ? '合併'
                      : '儲存'}
                  </button>
                  <button type="button" onClick={() => setEditing('')}>
                    取消
                  </button>
                </li>
              ) : (
                <li key={item.payee}>
                  <span className="fin-account-main">
                    <span>
                      <strong>{item.payee}</strong>
                      <small>
                        {item.uses} 筆 · 最近 {item.last}
                      </small>
                    </span>
                    <span>
                      {item.totals.map((total) => (
                        <small key={total.currency} className="fin-payee-total">
                          {total.expense
                            ? `支出 ${money(total.expense, total.currency)}`
                            : ''}
                          {total.expense && total.income ? ' · ' : ''}
                          {total.income
                            ? `收入 ${money(total.income, total.currency)}`
                            : ''}
                        </small>
                      ))}
                    </span>
                  </span>
                  <button
                    type="button"
                    aria-label={`重新命名 ${item.payee}`}
                    onClick={() => {
                      setEditing(item.payee);
                      setName(item.payee);
                    }}
                  >
                    <Pencil size={14} aria-hidden="true" />
                  </button>
                </li>
              )
            )}
          </ul>
          {shown.length > SHOWN && (
            <p className="fin-muted">
              還有 {shown.length - SHOWN} 個，請用搜尋縮小範圍。
            </p>
          )}
          {!shown.length && <p className="fin-muted">沒有符合的付款對象。</p>}
          <datalist id="fin-payee-names">
            {payees.map((item) => (
              <option key={item.payee} value={item.payee} />
            ))}
          </datalist>
        </>
      ) : (
        <p className="fin-empty">記帳時填寫的付款對象會列在這裡。</p>
      )}
    </section>
  );
}
