import { X } from 'lucide-react';
import { money } from '../finance-app-model';
import type { LedgerQuery, Summary } from './ledger-question';

export type Answer = {
  query: LedgerQuery;
  now: Summary;
  before: Summary | null;
  /** The API capped the list, so the total may be short. */
  capped: boolean;
};

/** `（42%）` of the currency's total; nothing for an empty total. */
const share = (amount: number, total: number | undefined) =>
  total ? `（${Math.round((amount / total) * 100)}%）` : '';

const amounts = (totals: Record<string, number>) =>
  Object.entries(totals).map(([currency, value]) => money(value, currency));

/**
 * FIN-AI03's report card: the numbers come from the ledger API, the model
 * only chose the filters shown in the title.
 */
export function LedgerAnswer({
  answer,
  accountName,
  onClose,
  onShow,
}: {
  answer: Answer;
  accountName: (id: string) => string | undefined;
  onClose: () => void;
  /** Opens 交易 filtered to what this answer counted. */
  onShow?: () => void;
}) {
  const { query, now, before } = answer;
  const verb = query.kind === 'income' ? '收入' : '支出';
  const scope = [
    query.category,
    query.payee && `「${query.payee}」`,
    query.accountId && accountName(query.accountId),
  ]
    .filter(Boolean)
    .join('・');
  const totals = amounts(now.totals);
  const change = (() => {
    if (!before) return '';
    const currencies = Object.keys({ ...now.totals, ...before.totals });
    if (currencies.length !== 1)
      return `${query.previous?.label}：${amounts(before.totals).join('、') || '0'}`;
    const [currency] = currencies;
    const was = before.totals[currency] ?? 0;
    const is = now.totals[currency] ?? 0;
    const diff = money(Math.abs(is - was), currency);
    const pct = was ? `（${Math.round(((is - was) / was) * 100)}%）` : '';
    return `${query.previous?.label} ${money(was, currency)}，${is >= was ? '多' : '少'} ${diff}${pct}`;
  })();
  return (
    <section className="fin-answer" aria-label={`${query.label}${verb}`}>
      <header>
        <span>
          {query.label}{' '}
          {query.from === query.to
            ? query.from
            : `${query.from.slice(5)}–${query.to.slice(5)}`}
          {scope && `・${scope}`}
        </span>
        <button type="button" aria-label="關閉回答" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
      </header>
      <strong className={query.kind === 'income' ? 'fin-in' : 'fin-out'}>
        {totals.length ? totals.join('、') : money(0, 'TWD')}
      </strong>
      <p className="fin-muted">
        {verb} {now.count} 筆{change && `；${change}`}
      </p>
      {query.uncertain.length > 0 && (
        <p className="fin-unsure">
          沒對上：
          {query.uncertain
            .map(
              (field) => ({ category: '分類', account: '帳戶' })[field] ?? field
            )
            .join('、')}
          ，已改算全部
        </p>
      )}
      {answer.capped && (
        <p className="fin-unsure">筆數超過 2000，只算了前 2000 筆</p>
      )}
      {now.parts.length > 1 && (
        <ul aria-label="明細">
          {now.parts.slice(0, 5).map((part) => (
            <li key={`${part.currency} ${part.label}`}>
              <span>{part.label}</span>
              <span>
                {money(part.amount, part.currency)}
                {share(part.amount, now.totals[part.currency])}
              </span>
            </li>
          ))}
        </ul>
      )}
      {!query.accountId && now.accounts.length > 1 && (
        <ul aria-label="付款方式">
          {now.accounts.slice(0, 5).map((item) => (
            <li key={item.accountId}>
              <span>{accountName(item.accountId) ?? '未知帳戶'}</span>
              <span>
                {money(item.amount, item.currency)}
                {share(item.amount, now.totals[item.currency])}
              </span>
            </li>
          ))}
        </ul>
      )}
      {now.largest.length > 0 && (
        <ul aria-label="最大的幾筆">
          {now.largest.map((entry) => (
            <li key={entry.id}>
              <span>
                {entry.date.slice(5)}{' '}
                {entry.payee || entry.category || '未命名'}
              </span>
              <span>{money(entry.amount, entry.currency)}</span>
            </li>
          ))}
        </ul>
      )}
      {onShow && (
        <button type="button" className="fin-answer-show" onClick={onShow}>
          看這些交易
        </button>
      )}
    </section>
  );
}
