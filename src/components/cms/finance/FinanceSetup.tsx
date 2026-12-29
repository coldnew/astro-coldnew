import { X } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { uniqueId } from '../browser-utils';
import {
  addMissingCategories,
  SUGGESTED_CATEGORIES,
} from './category-template';
import type { Shared } from './finance-types';
import { message } from './use-finance';

/** The accounts the first-run form creates, in order; empty names are skipped. */
export function setupAccounts(choice: {
  cash: boolean;
  bank: string;
  cards: string[];
}) {
  return [
    ...(choice.cash ? [{ name: '現金', type: 'cash' }] : []),
    ...(choice.bank.trim() ? [{ name: choice.bank.trim(), type: 'bank' }] : []),
    ...[
      ...new Set(choice.cards.map((card) => card.trim()).filter(Boolean)),
    ].map((name) => ({ name, type: 'credit' })),
  ];
}

/**
 * First run (an empty ledger): ask for the usual payment methods, each
 * credit card on its own, and offer the suggested categories, then create
 * them in one go. Everything can be changed later in 帳戶 and 分類.
 */
export function FinanceSetup({
  overview,
  call,
  onSaved,
  onError,
  onShowAccounts,
}: Shared) {
  const [cash, setCash] = useState(true);
  const [bank, setBank] = useState('銀行帳戶');
  const [cards, setCards] = useState<string[]>([]);
  const [card, setCard] = useState('');
  const [categories, setCategories] = useState(true);
  const [busy, setBusy] = useState(false);
  const addCard = () => {
    const name = card.trim();
    if (name && !cards.includes(name)) setCards([...cards, name]);
    setCard('');
  };
  const start = async (event: FormEvent) => {
    event.preventDefault();
    const accounts = setupAccounts({
      cash,
      bank,
      cards: [...cards, card],
    });
    if (!accounts.length) return onError('至少選一個付款方式');
    setBusy(true);
    try {
      for (const item of accounts)
        await call('/accounts', {
          id: uniqueId(),
          ...item,
          currency: overview.baseCurrency || 'TWD',
          opening: '0',
        });
      const added = categories
        ? await addMissingCategories(call, overview.categories, uniqueId)
        : 0;
      onSaved(
        `已建立 ${accounts.length} 個帳戶${added ? `與 ${added} 個分類` : ''}，可以開始記帳了`
      );
    } catch (reason) {
      onError(message(reason));
      setBusy(false);
    }
  };
  return (
    <form
      className="fin-setup"
      aria-labelledby="fin-setup-title"
      onSubmit={start}
    >
      <h2 id="fin-setup-title">開始記帳</h2>
      <p className="fin-muted">
        先告訴我你常用的付款方式，信用卡一張一張分開記。之後都可以在「帳戶」和「分類」改。
      </p>
      <fieldset disabled={busy}>
        <legend>付款方式</legend>
        <label className="fin-setup-row">
          <input
            type="checkbox"
            checked={cash}
            onChange={(event) => setCash(event.target.checked)}
          />
          現金
        </label>
        <label className="fin-setup-row">
          銀行帳戶
          <input
            aria-label="銀行帳戶名稱"
            placeholder="例如：玉山銀行（留空就不建立）"
            value={bank}
            onChange={(event) => setBank(event.target.value)}
          />
        </label>
        <div className="fin-setup-row">
          <input
            aria-label="信用卡名稱"
            placeholder="信用卡，例如：國泰 CUBE 卡"
            value={card}
            onChange={(event) => setCard(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                addCard();
              }
            }}
          />
          <button type="button" onClick={addCard}>
            加這張卡
          </button>
        </div>
        {cards.length > 0 && (
          <ul className="fin-setup-cards" aria-label="信用卡">
            {cards.map((name) => (
              <li key={name}>
                {name}
                <button
                  type="button"
                  aria-label={`移除 ${name}`}
                  onClick={() =>
                    setCards(cards.filter((item) => item !== name))
                  }
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </fieldset>
      <fieldset disabled={busy}>
        <legend>分類</legend>
        <label className="fin-setup-row">
          <input
            type="checkbox"
            checked={categories}
            onChange={(event) => setCategories(event.target.checked)}
          />
          <span>
            套用建議分類：
            {SUGGESTED_CATEGORIES.filter((item) => item.kind === 'expense')
              .map((item) => item.name)
              .join('、')}
          </span>
        </label>
      </fieldset>
      <div className="fin-setup-actions">
        <button type="submit" className="fin-primary" disabled={busy}>
          {busy ? '建立中…' : '開始記帳'}
        </button>
        <button type="button" disabled={busy} onClick={onShowAccounts}>
          自己到「帳戶」設定
        </button>
      </div>
    </form>
  );
}
