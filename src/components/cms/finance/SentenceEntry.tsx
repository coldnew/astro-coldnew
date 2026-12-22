import { Sparkles, X } from 'lucide-react';
import { type FormEvent, useRef, useState } from 'react';
import { uniqueId } from '../browser-utils';
import { cleanAmount, dayText, money } from '../finance-app-model';
import { aiRequest } from '../ServerSettings';
import type { Shared } from './finance-types';
import { message } from './use-finance';

/** What /ai/finance-parse returns (scripts/finance-parse.mjs). */
export type Draft = {
  kind: 'expense' | 'income' | 'transfer';
  amount: string;
  date: string;
  payee: string;
  category: string;
  accountId: string;
  toAccountId: string;
  memo: string;
  uncertain: string[];
};
type Card = Draft & { key: string };

const blocked = (draft: Draft) =>
  !draft.amount ||
  !draft.accountId ||
  (draft.kind === 'transfer' && !draft.toAccountId);

/**
 * 「今天全家午餐 180、星巴克 135 刷國泰」→ draft cards. Nothing is saved
 * until 全部確認; tapping a card moves it into the keypad form to fix.
 */
export function SentenceEntry({
  overview,
  call,
  onSaved,
  workspace,
  defaultAccountId,
  onEdit,
  onDone,
}: Pick<Shared, 'overview' | 'call' | 'onSaved' | 'workspace'> & {
  defaultAccountId: string;
  onEdit: (draft: Draft) => void;
  onDone?: () => void;
}) {
  const [text, setText] = useState('');
  const [cards, setCards] = useState<Card[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController>(undefined);
  const accounts = overview.accounts.filter((item) => !item.archived);
  const name = (id: string) => accounts.find((item) => item.id === id)?.name;
  const parse = async (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim() || busy) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      const { drafts } = await aiRequest<{ drafts: Draft[] }>(
        'ai/finance-parse',
        {
          workspaceId: workspace,
          text,
          today: dayText(new Date()),
          // Names only: no balances or history leave for the model.
          accounts: accounts.map(({ id, name }) => ({ id, name })),
          categories: overview.categories
            .filter((item) => !item.archived)
            .map(({ path, kind }) => ({ path, kind })),
          defaultAccountId,
        },
        controller.signal
      );
      if (!drafts.length) setError('這句話裡沒有找到交易');
      setCards(drafts.map((draft) => ({ ...draft, key: uniqueId() })));
      setText('');
    } catch (reason) {
      if (!controller.signal.aborted) setError(message(reason));
    } finally {
      setBusy(false);
    }
  };
  const confirmAll = async () => {
    setBusy(true);
    setError('');
    let saved = 0;
    try {
      for (const card of cards) {
        const currency =
          accounts.find((item) => item.id === card.accountId)?.currency ??
          'TWD';
        await call('/transactions', {
          id: uniqueId(),
          kind: card.kind,
          amount: cleanAmount(card.amount, currency),
          payee: card.payee,
          category: card.kind === 'transfer' ? '' : card.category,
          accountId: card.accountId,
          toAccountId: card.kind === 'transfer' ? card.toAccountId : undefined,
          date: card.date,
          memo: card.memo,
        });
        saved++;
        // A failure later on leaves only the unsaved cards.
        setCards((list) => list.filter((item) => item.key !== card.key));
      }
      onSaved(`已記 ${saved} 筆`);
      onDone?.();
    } catch (reason) {
      setError(`${saved ? `已記 ${saved} 筆；` : ''}${message(reason)}`);
    } finally {
      setBusy(false);
    }
  };
  const unsure = (card: Card, field: string) =>
    card.uncertain.includes(field) ? 'fin-unsure' : undefined;
  return (
    <div className="fin-sentence">
      <form className="fin-sentence-form" onSubmit={parse}>
        <input
          aria-label="一句話記帳"
          placeholder="說一句：全家午餐 180、星巴克 135 刷國泰"
          enterKeyHint="send"
          value={text}
          disabled={busy}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" aria-label="解析" disabled={busy || !text.trim()}>
          <Sparkles size={18} aria-hidden="true" />
        </button>
      </form>
      {busy && !cards.length && (
        <p className="fin-muted" role="status">
          解析中…
        </p>
      )}
      {error && (
        <p className="fin-entry-error" role="alert">
          {error}
        </p>
      )}
      {cards.length > 0 && (
        <>
          <ul className="fin-drafts" aria-label="待確認的交易">
            {cards.map((card) => {
              const currency =
                accounts.find((item) => item.id === card.accountId)?.currency ??
                'TWD';
              const amount = card.amount
                ? money(
                    Math.round(
                      Number(card.amount) * 10 ** (currency === 'JPY' ? 0 : 2)
                    ),
                    currency
                  )
                : '金額？';
              const label =
                card.payee ||
                (card.kind === 'transfer' ? '轉帳' : card.category || '未分類');
              return (
                <li key={card.key} className="fin-draft">
                  <button
                    type="button"
                    aria-label={`修改：${label} ${amount}`}
                    onClick={() => {
                      setCards((list) =>
                        list.filter((item) => item.key !== card.key)
                      );
                      onEdit(card);
                    }}
                  >
                    <strong className={unsure(card, 'amount')}>
                      {card.kind === 'income' ? '+' : ''}
                      {amount}
                    </strong>
                    <span>{label}</span>
                    <small>
                      {card.kind !== 'transfer' && (
                        <span className={unsure(card, 'category')}>
                          {card.category || '未分類'}
                        </span>
                      )}
                      <span className={unsure(card, 'account')}>
                        {name(card.accountId) ?? '帳戶？'}
                      </span>
                      {card.kind === 'transfer' && (
                        <span className={unsure(card, 'toAccount')}>
                          → {name(card.toAccountId) ?? '轉入帳戶？'}
                        </span>
                      )}
                      <span className={unsure(card, 'date')}>{card.date}</span>
                    </small>
                  </button>
                  <button
                    type="button"
                    className="fin-draft-remove"
                    aria-label={`移除：${label}`}
                    onClick={() =>
                      setCards((list) =>
                        list.filter((item) => item.key !== card.key)
                      )
                    }
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            className="fin-primary fin-drafts-confirm"
            disabled={busy || cards.some(blocked)}
            onClick={confirmAll}
          >
            {cards.some(blocked)
              ? '有欄位要補，點卡片修改'
              : `全部確認（${cards.length} 筆）`}
          </button>
        </>
      )}
    </div>
  );
}
