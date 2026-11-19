import { Plus } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { uniqueId } from '../browser-utils';
import { cleanAmount, dayText, type Entry, money } from '../finance-app-model';
import type { Shared } from './finance-types';
import { message } from './use-finance';

/** One line to record income, an expense or a transfer, keyboard first. */
export function QuickEntry({
  overview,
  call,
  onSaved,
  onError,
  focus = 0,
}: Shared & { focus?: number }) {
  const open = overview.accounts.filter((item) => !item.archived);
  const [kind, setKind] = useState<Entry['kind']>('expense');
  const [amount, setAmount] = useState('');
  const [payee, setPayee] = useState('');
  const [category, setCategory] = useState('');
  const [accountId, setAccountId] = useState(open[0]?.id ?? '');
  const [toAccountId, setToAccountId] = useState('');
  const [toAmount, setToAmount] = useState('');
  const [date, setDate] = useState(dayText(new Date()));
  const [tags, setTags] = useState('');
  const [memo, setMemo] = useState('');
  const [busy, setBusy] = useState(false);
  const touched = useRef(false);
  const amountRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focus) amountRef.current?.focus();
  }, [focus]);
  useEffect(() => {
    if (!open.some((item) => item.id === accountId))
      setAccountId(open[0]?.id ?? '');
  }, [open, accountId]);
  const account = open.find((item) => item.id === accountId);
  const currency = account?.currency ?? 'TWD';
  const paths = overview.categories
    .filter((item) => item.kind === kind && !item.archived)
    .map((item) => item.path);
  // A known payee brings back what it was recorded with last time.
  const pickPayee = (value: string) => {
    setPayee(value);
    const known = overview.payees.find((item) => item.payee === value);
    if (touched.current) return;
    if (!known) {
      // A new payee: a matching rule suggests the category.
      const needle = value.toLowerCase();
      const rule = overview.rules.find(
        (item) =>
          (!item.kind || item.kind === kind) &&
          needle.includes(item.keyword.toLowerCase())
      );
      if (rule && kind !== 'transfer') setCategory(rule.category);
      return;
    }
    if (known.kind !== 'transfer') {
      setKind(known.kind);
      setCategory(known.category);
    }
    if (open.some((item) => item.id === known.accountId))
      setAccountId(known.accountId);
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = cleanAmount(amount, currency);
    if (!account) return onError('請先在「帳戶」建立帳戶');
    if (!value || Number(value) <= 0) return onError('請輸入大於零的金額');
    if (kind === 'transfer' && !toAccountId) return onError('請選擇轉入帳戶');
    const target = open.find((item) => item.id === toAccountId);
    const crossing =
      kind === 'transfer' && target && target.currency !== currency;
    const arrived = crossing ? cleanAmount(toAmount, target.currency) : '';
    if (crossing && !arrived)
      return onError(`請輸入轉入的 ${target.currency} 金額`);
    setBusy(true);
    try {
      await call('/transactions', {
        id: uniqueId(),
        kind,
        amount: value,
        payee,
        category: kind === 'transfer' ? '' : category,
        accountId,
        toAccountId: kind === 'transfer' ? toAccountId : undefined,
        toAmount: crossing ? arrived : undefined,
        date,
        tags,
        memo,
      });
      onSaved(
        `已記一筆：${payee || (kind === 'transfer' ? '轉帳' : category || '未分類')} ${money(Math.round(Number(value) * 10 ** (currency === 'JPY' ? 0 : 2)), currency)}`
      );
      setAmount('');
      setToAmount('');
      setPayee('');
      setMemo('');
      setTags('');
      touched.current = false;
      amountRef.current?.focus();
    } catch (reason) {
      onError(message(reason));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="fin-quick" aria-label="記一筆" onSubmit={submit}>
      <div className="fin-kinds" role="radiogroup" aria-label="類型">
        {(
          [
            ['expense', '支出'],
            ['income', '收入'],
            ['transfer', '轉帳'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={kind === key}
            onClick={() => setKind(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <input
        ref={amountRef}
        aria-label="金額"
        inputMode="decimal"
        placeholder={`金額（${currency}）`}
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
      />
      <input
        aria-label="對象"
        placeholder="對象（店家、人）"
        list="fin-payees"
        value={payee}
        onChange={(event) => pickPayee(event.target.value)}
      />
      {kind !== 'transfer' && (
        <input
          aria-label="分類"
          placeholder="分類"
          list={`fin-categories-${kind}`}
          value={category}
          onChange={(event) => {
            touched.current = true;
            setCategory(event.target.value);
          }}
        />
      )}
      <select
        aria-label={kind === 'transfer' ? '轉出帳戶' : '帳戶'}
        value={accountId}
        onChange={(event) => {
          touched.current = true;
          setAccountId(event.target.value);
        }}
      >
        {open.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>
      {kind === 'transfer' && (
        <select
          aria-label="轉入帳戶"
          value={toAccountId}
          onChange={(event) => setToAccountId(event.target.value)}
        >
          <option value="">轉入帳戶…</option>
          {open
            .filter((item) => item.id !== accountId)
            .map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
                {item.currency !== currency ? `（${item.currency}）` : ''}
              </option>
            ))}
        </select>
      )}
      {kind === 'transfer' &&
        (() => {
          const target = open.find((item) => item.id === toAccountId);
          return target && target.currency !== currency ? (
            <input
              aria-label="轉入金額"
              inputMode="decimal"
              placeholder={`轉入金額（${target.currency}）`}
              value={toAmount}
              onChange={(event) => setToAmount(event.target.value)}
            />
          ) : null;
        })()}
      <input
        aria-label="日期"
        type="date"
        value={date}
        onChange={(event) => setDate(event.target.value)}
      />
      <input
        aria-label="標籤"
        placeholder="標籤（逗號分隔）"
        list="fin-tags"
        value={tags}
        onChange={(event) => setTags(event.target.value)}
      />
      <input
        aria-label="備註"
        placeholder="備註"
        value={memo}
        onChange={(event) => setMemo(event.target.value)}
      />
      <button type="submit" className="fin-primary" disabled={busy}>
        <Plus size={15} aria-hidden="true" /> 記一筆
      </button>
      <datalist id="fin-payees">
        {overview.payees.map((item) => (
          <option key={item.payee} value={item.payee} />
        ))}
      </datalist>
      {(['income', 'expense'] as const).map((key) => (
        <datalist key={key} id={`fin-categories-${key}`}>
          {overview.categories
            .filter((item) => item.kind === key && !item.archived)
            .map((item) => (
              <option key={item.id} value={item.path} />
            ))}
        </datalist>
      ))}
      <datalist id="fin-tags">
        {overview.tags.map((tag) => (
          <option key={tag} value={tag} />
        ))}
      </datalist>
      {kind !== 'transfer' && paths.length === 0 && (
        <small className="fin-muted">
          輸入新的分類名稱即可，之後可在「分類」整理。
        </small>
      )}
    </form>
  );
}
