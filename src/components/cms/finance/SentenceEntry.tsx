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
import type { Inbox } from './use-inbox';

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
/** A draft from a 待確認 item: `item` and `index` say which. */
type Card = Draft & {
  key: string;
  item: string;
  index: number;
  photo: boolean;
};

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
  inbox,
}: Pick<Shared, 'overview' | 'call' | 'onSaved' | 'workspace'> & {
  defaultAccountId: string;
  onEdit: (draft: Draft) => void;
  onDone?: () => void;
  inbox: Inbox;
}) {
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  // Cards already confirmed, fixed in the keypad or removed here.
  const [handled, setHandled] = useState<string[]>([]);
  const handledRef = useRef<string[]>([]);
  const cards: Card[] = inbox.items
    .flatMap((item) =>
      item.status === 'ready'
        ? item.drafts.map((draft, index) => ({
            ...draft,
            key: `${item.id}:${index}`,
            item: item.id,
            index,
            photo: item.photo,
          }))
        : []
    )
    .filter((card) => !handled.includes(card.key));
  const waiting = inbox.items.filter(
    (item) => item.status !== 'ready' || !item.drafts.length
  );
  /**
   * Marks cards handled; an item with none left is done on the server
   * (its photo too), so it is not offered again.
   */
  const handle = async (done: Card[]) => {
    const keys = [...handledRef.current, ...done.map((card) => card.key)];
    handledRef.current = keys;
    setHandled(keys);
    for (const id of new Set(done.map((card) => card.item))) {
      const item = inbox.items.find((row) => row.id === id);
      if (item?.drafts.every((_, index) => keys.includes(`${id}:${index}`)))
        await call('/inbox/remove', { id }).catch(() => {});
    }
    inbox.reload();
  };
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
    } catch (reason) {
      if (!controller.signal.aborted) setError(message(reason));
    } finally {
      setBusy(false);
    }
  };
  /**
   * Hands a sentence or photo to the server to read in the background, so
   * the app can be closed; a question is answered now instead.
   */
  const keep = async (input: Record<string, unknown>) => {
    setBusy(true);
    setError('');
    setNote('');
    try {
      const result = await call<{ question?: boolean }>('/inbox', {
        ...input,
        today: dayText(new Date()),
        defaultAccountId,
      });
      if (result.question) return { question: true };
      setNote('已交給 AI 在背景整理，可以關掉 App；整理好會出現在「待確認」。');
      inbox.reload();
      return {};
    } finally {
      setBusy(false);
    }
  };
  const parse = async (event: FormEvent) => {
    event.preventDefault();
    const sentence = text.trim();
    if (!sentence || busy) return;
    try {
      if ((await keep({ text: sentence })).question)
        await ask('ai/finance-parse', { text: sentence });
      else setText('');
    } catch (reason) {
      setError(message(reason));
    }
  };
  const readPhoto = async (file: File | undefined) => {
    if (!file || busy) return;
    try {
      const photo = await shrinkPhoto(file);
      await keep({ image: photo.url, name: photo.file.name });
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
        // The receipt photo goes with the first card read from it.
        const attach =
          card.photo &&
          !cards.some(
            (other) => other.item === card.item && other.index < card.index
          );
        try {
          if (attach)
            await call('/inbox/attach', { id: card.item, transactionId: id });
        } catch (reason) {
          await handle([card]);
          throw new Error(
            `「${card.payee || '交易'}」已入帳，但收據沒附上：${message(reason)}；可在交易中再附加`
          );
        }
        // Saved: a failure later on leaves only the unsaved cards.
        await handle([card]);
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
      {note && (
        <p className="fin-muted" role="status">
          {note}
        </p>
      )}
      {waiting.length > 0 && (
        <ul className="fin-inbox" aria-label="整理中">
          {waiting.map((item) => (
            <li key={item.id}>
              <span>
                {item.photo ? '收據照片' : `「${item.text}」`}
                <small>
                  {item.status === 'queued'
                    ? '排隊中'
                    : item.status === 'working'
                      ? 'AI 整理中…'
                      : item.error}
                </small>
              </span>
              {item.status === 'failed' && (
                <button
                  type="button"
                  onClick={() =>
                    void call('/inbox/retry', { id: item.id })
                      .then(inbox.reload)
                      .catch((reason) => setError(message(reason)))
                  }
                >
                  重試
                </button>
              )}
              {(item.status === 'failed' || item.status === 'ready') && (
                <button
                  type="button"
                  aria-label={`刪除：${item.photo ? '收據照片' : item.text}`}
                  onClick={() =>
                    void call('/inbox/remove', { id: item.id })
                      .then(inbox.reload)
                      .catch((reason) => setError(message(reason)))
                  }
                >
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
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
                      void handle([card]);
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
                    onClick={() => void handle([card])}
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
