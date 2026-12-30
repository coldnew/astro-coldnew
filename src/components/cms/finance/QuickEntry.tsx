import { Plus } from 'lucide-react';
import {
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import { uniqueId } from '../browser-utils';
import {
  cleanAmount,
  dayText,
  type Entry,
  keypadPress,
  money,
  recentCategories,
} from '../finance-app-model';
import type { Shared } from './finance-types';
import { InboxQueue } from './InboxQueue';
import { attachReceipt, type Draft, SentenceEntry } from './SentenceEntry';
import { message } from './use-finance';
import { type Inbox, useInbox } from './use-inbox';

const PHONE = '(pointer: coarse) and (max-width: 640px)';
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'];

/** Phones get a ＋ button and a bottom sheet with a keypad; wider screens keep the inline form. */
/** The last ⌘K/＋ request already shown, so remounting 總覽 does not reopen it. */
let shownFocus = 0;

export function QuickEntrySlot(props: Shared & { focus?: number }) {
  const [phone, setPhone] = useState(() => matchMedia(PHONE).matches);
  const sheet = useRef<HTMLDivElement>(null);
  const inbox = useInbox(props.call, props.version, props.workspace);
  useEffect(() => {
    const media = matchMedia(PHONE);
    const change = () => setPhone(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  // ⌘K「記一筆」opens the sheet on a phone.
  useEffect(() => {
    if (!phone || !props.focus || props.focus <= shownFocus) return;
    shownFocus = props.focus;
    sheet.current?.showPopover();
  }, [phone, props.focus]);
  if (!phone)
    return (
      <>
        <InboxQueue inbox={inbox} call={props.call} />
        <QuickEntry {...props} inbox={inbox} />
      </>
    );
  return (
    <>
      <InboxQueue
        inbox={inbox}
        call={props.call}
        confirmTarget="fin-entry-sheet"
      />
      <button
        type="button"
        className="fin-fab"
        popoverTarget="fin-entry-sheet"
        aria-label="記一筆"
      >
        <Plus size={26} aria-hidden="true" />
      </button>
      <div
        ref={sheet}
        id="fin-entry-sheet"
        className="fin-entry-sheet"
        popover="auto"
        role="dialog"
        aria-label="記一筆"
      >
        <QuickEntry
          {...props}
          focus={0}
          sheet
          inbox={inbox}
          onDone={() => sheet.current?.hidePopover()}
        />
      </div>
    </>
  );
}

/** One line to record income, an expense or a transfer, keyboard first. */
export function QuickEntry({
  overview,
  call,
  onSaved,
  workspace,
  onShowAccounts,
  onShowTransactions,
  focus = 0,
  sheet = false,
  onDone,
  inbox,
}: Shared & {
  focus?: number;
  sheet?: boolean;
  onDone?: () => void;
  inbox?: Inbox;
}) {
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
  // A receipt card moved into the keypad keeps its photo until saved.
  const [receipt, setReceipt] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>();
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
    const fail = (text: string) => {
      setFeedback({ text, error: true });
    };
    if (!account) return fail('請先在「帳戶」建立帳戶');
    if (!value || Number(value) <= 0) return fail('請輸入大於零的金額');
    if (kind === 'transfer' && !toAccountId) return fail('請選擇轉入帳戶');
    const target = open.find((item) => item.id === toAccountId);
    const crossing =
      kind === 'transfer' && target && target.currency !== currency;
    const arrived = crossing ? cleanAmount(toAmount, target.currency) : '';
    if (crossing && !arrived)
      return fail(`請輸入轉入的 ${target.currency} 金額`);
    setBusy(true);
    try {
      const id = uniqueId();
      const { queued } = await call<{ queued?: boolean }>('/transactions', {
        id,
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
      const what = `${payee || (kind === 'transfer' ? '轉帳' : category || '未分類')} ${money(Math.round(Number(value) * 10 ** (currency === 'JPY' ? 0 : 2)), currency)}`;
      const text = queued
        ? `離線：已暫存「${what}」，連線後送出`
        : `已記一筆：${what}`;
      const photo = receipt;
      setReceipt(undefined);
      // Saved either way: a failed upload must not invite a second save.
      const unattached =
        photo && queued
          ? `${text}；收據要等連線後在交易中附加`
          : photo &&
            (await attachReceipt(workspace, id, photo).then(
              () => '',
              (reason) =>
                `${text}，但收據沒附上：${message(reason)}；可在交易中再附加`
            ));
      onSaved(text);
      setFeedback(
        unattached ? { text: unattached, error: true } : { text, error: false }
      );
      setAmount('');
      setToAmount('');
      setPayee('');
      setMemo('');
      setTags('');
      touched.current = false;
      if (!matchMedia('(pointer: coarse)').matches) amountRef.current?.focus();
      if (!unattached) onDone?.();
    } catch (reason) {
      fail(message(reason));
    } finally {
      setBusy(false);
    }
  };
  const press = (key: string) => {
    setAmount((value) => keypadPress(value, key, currency));
    setFeedback(undefined);
  };
  // A hardware keyboard drives the keypad too, except while typing in a field.
  const typeKey = (event: KeyboardEvent) => {
    if ((event.target as Element).closest('input, select, textarea')) return;
    const key = event.key === 'Backspace' ? '⌫' : event.key;
    if (!KEYS.includes(key)) return;
    event.preventDefault();
    press(key);
  };
  const kinds = (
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
          onClick={() => {
            setKind(key);
            setFeedback(undefined);
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
  const lists = (
    <>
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
    </>
  );
  const notice = feedback && (
    <p
      className={feedback.error ? 'fin-entry-error' : 'fin-entry-saved'}
      role={feedback.error ? 'alert' : undefined}
    >
      {feedback.text}
    </p>
  );
  const target = open.find((item) => item.id === toAccountId);
  const toField = kind === 'transfer' && (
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
  );
  const toAmountField = kind === 'transfer' &&
    target &&
    target.currency !== currency && (
      <input
        aria-label="轉入金額"
        inputMode="decimal"
        placeholder={`轉入金額（${target.currency}）`}
        value={toAmount}
        onChange={(event) => setToAmount(event.target.value)}
      />
    );
  const accountField = (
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
  );
  // A draft card to fix: its fields fill the form.
  const edit = (draft: Draft) => {
    touched.current = true;
    setKind(draft.kind);
    setAmount(draft.amount);
    setPayee(draft.payee);
    setCategory(draft.category);
    if (draft.accountId) setAccountId(draft.accountId);
    setToAccountId(draft.toAccountId);
    setDate(draft.date);
    setMemo(draft.memo);
    setReceipt(draft.receipt);
    setFeedback(undefined);
  };
  const sentence = inbox && (
    <SentenceEntry
      overview={overview}
      call={call}
      onSaved={onSaved}
      workspace={workspace}
      defaultAccountId={accountId}
      onEdit={edit}
      onDone={onDone}
      onShowTransactions={onShowTransactions}
      inbox={inbox}
      queue={sheet}
    />
  );
  if (open.length > 0 && sheet) {
    const picks = recentCategories(overview.payees, overview.categories, kind);
    return (
      <>
        {sentence}
        <form
          className="fin-entry-sheet-form"
          aria-label="記一筆"
          onSubmit={submit}
          onKeyDown={typeKey}
        >
          {kinds}
          <output
            className="fin-entry-amount"
            aria-live="polite"
            aria-label="金額"
          >
            <span>{amount || '0'}</span>
            <small>{currency}</small>
          </output>
          {kind !== 'transfer' && (
            <div
              className="fin-entry-picks"
              role="radiogroup"
              aria-label="分類"
            >
              {picks.slice(0, 12).map((path) => (
                <button
                  key={path}
                  type="button"
                  role="radio"
                  aria-checked={category === path}
                  onClick={() => {
                    touched.current = true;
                    setCategory(category === path ? '' : path);
                  }}
                >
                  {path}
                </button>
              ))}
              <input
                aria-label="分類"
                placeholder={picks.length ? '其他分類' : '分類'}
                list={`fin-categories-${kind}`}
                value={picks.includes(category) ? '' : category}
                onChange={(event) => {
                  touched.current = true;
                  setCategory(event.target.value);
                }}
              />
            </div>
          )}
          <div className="fin-entry-pills">
            {accountField}
            {toField}
            <input
              aria-label="日期"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
            <input
              aria-label="對象"
              placeholder="對象"
              list="fin-payees"
              value={payee}
              onChange={(event) => pickPayee(event.target.value)}
            />
            {toAmountField}
          </div>
          <div className="fin-keypad">
            {KEYS.map((key) => (
              <button
                key={key}
                type="button"
                aria-label={key === '⌫' ? '刪除一位' : key}
                onClick={() => press(key)}
              >
                {key}
              </button>
            ))}
          </div>
          {notice}
          <button type="submit" className="fin-primary" disabled={busy}>
            {busy ? '記錄中…' : '儲存'}
          </button>
          {lists}
        </form>
      </>
    );
  }
  if (open.length === 0)
    return (
      <section className="fin-empty fin-entry-start" aria-label="開始記帳">
        <h2>先建立一個帳戶</h2>
        <p>建立現金或銀行帳戶後，就能記下第一筆收支。</p>
        <button type="button" className="fin-primary" onClick={onShowAccounts}>
          建立帳戶
        </button>
      </section>
    );
  return (
    <>
      {sentence}
      <form
        className="fin-quick fin-entry-quick"
        aria-label="記一筆"
        onSubmit={submit}
      >
        {kinds}
        <input
          ref={amountRef}
          aria-label="金額"
          inputMode="decimal"
          placeholder={`金額（${currency}）`}
          value={amount}
          onChange={(event) => {
            setAmount(event.target.value);
            setFeedback(undefined);
          }}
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
        {accountField}
        {toField}
        {toAmountField}
        <button type="submit" className="fin-primary" disabled={busy}>
          <Plus size={15} aria-hidden="true" /> {busy ? '記錄中…' : '記一筆'}
        </button>
        <details className="fin-entry-options">
          <summary>
            日期、標籤與備註{' '}
            <small>{date === dayText(new Date()) ? '今天' : date}</small>
          </summary>
          <div className="fin-entry-option-fields">
            <label>
              日期
              <input
                aria-label="日期"
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </label>
            <label>
              標籤
              <input
                aria-label="標籤"
                placeholder="逗號分隔"
                list="fin-tags"
                value={tags}
                onChange={(event) => setTags(event.target.value)}
              />
            </label>
            <label>
              備註
              <input
                aria-label="備註"
                placeholder="補充說明"
                value={memo}
                onChange={(event) => setMemo(event.target.value)}
              />
            </label>
          </div>
        </details>
        {notice}
        {lists}
        {kind !== 'transfer' && paths.length === 0 && (
          <small className="fin-muted">
            輸入新的分類名稱即可，之後可在「分類」整理。
          </small>
        )}
      </form>
    </>
  );
}
