import { Camera, Sparkles, X } from 'lucide-react';
import { type FormEvent, useRef, useState } from 'react';
import { uniqueId } from '../browser-utils';
import type { Entry } from '../finance-app-model';
import { cleanAmount, dayText, money } from '../finance-app-model';
import { aiRequest } from '../ServerSettings';
import type { Shared } from './finance-types';
import { type Answer, LedgerAnswer } from './LedgerAnswer';
import { type LedgerQuery, queryParams, summarize } from './ledger-question';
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
  /** The receipt photo a draft was read from, attached once saved. */
  receipt?: File;
};
type Card = Draft & { key: string };

/**
 * A photo as a JPEG at most 1600 px on its long side: small enough for a
 * local vision model and the receipt store, and HEIC from the iPhone
 * camera becomes JPEG on the way.
 */
async function shrinkPhoto(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) =>
    canvas.toBlob(done, 'image/jpeg', 0.85)
  );
  if (!blob) throw new Error('無法讀取這張照片');
  const name = `${file.name.replace(/\.[^.]*$/, '') || '收據'}.jpg`;
  const url = await new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });
  return { file: new File([blob], name, { type: 'image/jpeg' }), url };
}

/** Attaches a receipt photo to a saved transaction. */
export async function attachReceipt(
  workspace: string,
  transactionId: string,
  file: File
) {
  const response = await fetch(
    `/api/workspace/finance/receipts/upload?${new URLSearchParams({ workspace, transactionId, name: file.name })}`,
    { method: 'POST', body: file }
  );
  if (!response.ok) {
    const data = await response.json().catch(() => undefined);
    throw new Error(data?.error || `收據上傳失敗（HTTP ${response.status}）`);
  }
}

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
  const [answer, setAnswer] = useState<Answer | null>(null);
  const request = useRef<AbortController>(undefined);
  const accounts = overview.accounts.filter((item) => !item.archived);
  const name = (id: string) => accounts.find((item) => item.id === id)?.name;
  const ask = async (
    route: string,
    input: Record<string, unknown>,
    receipt?: File
  ) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      const { drafts = [], query } = await aiRequest<{
        drafts?: Draft[];
        query?: LedgerQuery;
      }>(
        route,
        {
          ...input,
          workspaceId: workspace,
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
      if (query) {
        // The numbers come from the ledger, not from the model.
        const load = (range: { from: string; to: string }) =>
          call<{ entries: Entry[]; more: boolean }>(
            '/transactions',
            undefined,
            queryParams(query, range)
          );
        const [now, before] = await Promise.all([
          load(query),
          query.previous ? load(query.previous) : null,
        ]);
        controller.signal.throwIfAborted();
        setAnswer({
          query,
          now: summarize(now.entries, query),
          before: before && summarize(before.entries, query),
          capped: now.more || Boolean(before?.more),
        });
        setText('');
        return;
      }
      if (!drafts.length)
        setError(receipt ? '這張照片裡沒有讀到交易' : '這句話裡沒有找到交易');
      setCards((list) => [
        ...list,
        ...drafts.map((draft) => ({ ...draft, receipt, key: uniqueId() })),
      ]);
      if (!receipt) setText('');
    } catch (reason) {
      if (!controller.signal.aborted) setError(message(reason));
    } finally {
      setBusy(false);
    }
  };
  const parse = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim() && !busy) void ask('ai/finance-parse', { text });
  };
  const readPhoto = async (file: File | undefined) => {
    if (!file || busy) return;
    try {
      const photo = await shrinkPhoto(file);
      await ask('ai/finance-receipt', { image: photo.url }, photo.file);
    } catch (reason) {
      setError(message(reason));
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
        const id = uniqueId();
        await call('/transactions', {
          id,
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
        if (card.receipt)
          await attachReceipt(workspace, id, card.receipt).catch((reason) => {
            throw new Error(
              `「${card.payee || '交易'}」已入帳，但收據沒附上：${message(reason)}；可在交易中再附加`
            );
          });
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
          aria-label="一句話記帳或提問"
          placeholder="記一句或問一句：全家午餐 180／這個月吃飯花多少"
          enterKeyHint="send"
          value={text}
          disabled={busy}
          onChange={(event) => setText(event.target.value)}
        />
        <label className="fin-sentence-photo" aria-disabled={busy}>
          <Camera size={18} aria-hidden="true" />
          <input
            type="file"
            accept="image/*"
            aria-label="拍收據"
            disabled={busy}
            onChange={(event) => {
              void readPhoto(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </label>
        <button type="submit" aria-label="解析" disabled={busy || !text.trim()}>
          <Sparkles size={18} aria-hidden="true" />
        </button>
      </form>
      {busy && !cards.length && (
        <p className="fin-muted" role="status">
          讀取中…
        </p>
      )}
      {answer && (
        <LedgerAnswer
          answer={answer}
          accountName={(id) => name(id)}
          onClose={() => setAnswer(null)}
        />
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
