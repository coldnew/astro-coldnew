import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ask } from './ask';
import type { Overview } from './finance-types';
import { message, type useFinance } from './use-finance';

type ImportPreview = {
  header: string[];
  mapping: Record<string, number>;
  rows: {
    line: number;
    date: string;
    kind: 'income' | 'expense' | null;
    amount: string;
    payee: string;
    category: string;
    error: string;
    status: 'new' | 'duplicate' | 'error';
  }[];
};
const IMPORT_FIELDS: [string, string][] = [
  ['date', '日期'],
  ['amount', '金額（正負號）'],
  ['expense', '支出金額'],
  ['income', '收入金額'],
  ['payee', '對象／摘要'],
  ['category', '分類'],
  ['memo', '備註'],
  ['tags', '標籤'],
];

/** Statement CSV → preview with column mapping, duplicates and errors → import. */
export function ImportDialog({
  overview,
  call,
  onClose,
  onDone,
  onError,
}: {
  overview: Overview;
  call: ReturnType<typeof useFinance>;
  onClose: () => void;
  onDone: (text: string) => void;
  onError: (error: string) => void;
}) {
  const open = overview.accounts.filter((item) => !item.archived);
  const [accountId, setAccountId] = useState(open[0]?.id ?? '');
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [mapping, setMapping] = useState<Record<string, number> | null>(null);
  const [dateFormat, setDateFormat] = useState('auto');
  const [sign, setSign] = useState('income-positive');
  const [preview, setPreview] = useState<ImportPreview>();
  const [history, setHistory] = useState<
    {
      id: string;
      fileName: string;
      createdAt: string;
      count: number;
      accountId: string;
    }[]
  >([]);
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: local means reload
  useEffect(() => {
    call<{ imports: typeof history }>('/imports')
      .then((data) => setHistory(data.imports))
      .catch(() => {});
  }, [call, local]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: options by value
  useEffect(() => {
    if (!file || !accountId) return;
    let live = true;
    call<ImportPreview>('/import/preview', {
      accountId,
      csv: file.text,
      ...(mapping ? { mapping } : {}),
      dateFormat,
      sign,
    })
      .then((data) => {
        if (!live) return;
        setPreview(data);
        if (!mapping) setMapping(data.mapping);
      })
      .catch((reason) => live && onError(message(reason)));
    return () => {
      live = false;
    };
  }, [call, file, accountId, JSON.stringify(mapping), dateFormat, sign]);
  const counts = preview
    ? {
        new: preview.rows.filter((row) => row.status === 'new').length,
        duplicate: preview.rows.filter((row) => row.status === 'duplicate')
          .length,
        error: preview.rows.filter((row) => row.status === 'error').length,
      }
    : null;
  const currency =
    open.find((item) => item.id === accountId)?.currency ?? 'TWD';
  return (
    <div className="fin-dialog-backdrop">
      <div
        className="fin-dialog fin-import"
        role="dialog"
        aria-modal="true"
        aria-label="匯入 CSV"
      >
        <header>
          <h2>匯入對帳單 CSV</h2>
          <button type="button" aria-label="關閉" onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        <div className="fin-dialog-grid">
          <label>
            匯入到帳戶
            <select
              value={accountId}
              onChange={(event) => setAccountId(event.target.value)}
            >
              {open.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            CSV 檔案
            <input
              type="file"
              accept=".csv,text/csv,text/plain"
              aria-label="CSV 檔案"
              onChange={async (event) => {
                const chosen = event.target.files?.[0];
                if (!chosen) return;
                setMapping(null);
                setPreview(undefined);
                setFile({ name: chosen.name, text: await chosen.text() });
              }}
            />
          </label>
          <label>
            日期格式
            <select
              aria-label="日期格式"
              value={dateFormat}
              onChange={(event) => setDateFormat(event.target.value)}
            >
              <option value="auto">自動判斷</option>
              <option value="ymd">年/月/日</option>
              <option value="roc">民國年/月/日</option>
              <option value="mdy">月/日/年</option>
              <option value="dmy">日/月/年</option>
            </select>
          </label>
          <label>
            單一金額欄的正負
            <select
              aria-label="金額正負"
              value={sign}
              onChange={(event) => setSign(event.target.value)}
            >
              <option value="income-positive">正數是收入（存入）</option>
              <option value="expense-positive">
                正數是支出（例如信用卡帳單）
              </option>
            </select>
          </label>
        </div>
        {preview && mapping && (
          <>
            <fieldset className="fin-mapping">
              <legend>欄位對應</legend>
              {IMPORT_FIELDS.map(([field, label]) => (
                <label key={field}>
                  {label}
                  <select
                    aria-label={`欄位 ${label}`}
                    value={mapping[field] ?? -1}
                    onChange={(event) =>
                      setMapping({
                        ...mapping,
                        [field]: Number(event.target.value),
                      })
                    }
                  >
                    <option value={-1}>（不使用）</option>
                    {preview.header.map((name, index) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: header names can repeat
                      <option key={index} value={index}>
                        {name || `第 ${index + 1} 欄`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </fieldset>
            {counts && (
              <p role="status" className="fin-summary">
                新交易 {counts.new} 筆 · 已存在（略過）{counts.duplicate} 筆
                {counts.error
                  ? ` · 無法辨識 ${counts.error} 筆（需修正對應或格式才能匯入）`
                  : ''}
              </p>
            )}
            <div className="fin-table-scroll fin-import-preview">
              <table className="fin-table" aria-label="匯入預覽">
                <thead>
                  <tr>
                    <th scope="col">列</th>
                    <th scope="col">日期</th>
                    <th scope="col">對象</th>
                    <th scope="col">分類</th>
                    <th scope="col" className="fin-num">
                      金額
                    </th>
                    <th scope="col">狀態</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.slice(0, 200).map((row) => (
                    <tr
                      key={row.line}
                      className={
                        row.status === 'duplicate' ? 'fin-deleted' : undefined
                      }
                    >
                      <td>{row.line}</td>
                      <td>{row.date || '—'}</td>
                      <td>{row.payee}</td>
                      <td>{row.category || '未分類'}</td>
                      <td
                        className={`fin-num ${row.kind === 'expense' ? 'fin-out' : 'fin-in'}`}
                      >
                        {row.amount
                          ? `${row.kind === 'expense' ? '-' : ''}${row.amount} ${currency}`
                          : ''}
                      </td>
                      <td
                        className={
                          row.status === 'error' ? 'fin-out' : undefined
                        }
                      >
                        {row.status === 'new'
                          ? '新'
                          : row.status === 'duplicate'
                            ? '已存在'
                            : row.error}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {history.length > 0 && (
          <details className="fin-archived">
            <summary>匯入紀錄（{history.length}）</summary>
            <ul className="fin-account-rows">
              {history.map((item) => (
                <li key={item.id}>
                  <span className="fin-account-main">
                    <span>
                      <strong>{item.fileName || '（未命名）'}</strong>
                      <small>
                        {new Date(item.createdAt).toLocaleString('zh-TW')} ·{' '}
                        {item.count} 筆 ·{' '}
                        {
                          overview.accounts.find((a) => a.id === item.accountId)
                            ?.name
                        }
                      </small>
                    </span>
                  </span>
                  <button
                    type="button"
                    className="fin-danger"
                    onClick={async () => {
                      if (
                        !(await ask(
                          `撤銷「${item.fileName}」匯入的 ${item.count} 筆交易？`,
                          '撤銷',
                          true
                        ))
                      )
                        return;
                      try {
                        const result = await call<{ removed: number }>(
                          '/imports/undo',
                          { id: item.id }
                        );
                        setLocal((n) => n + 1);
                        onDone(`已撤銷匯入，移除 ${result.removed} 筆`);
                      } catch (reason) {
                        onError(message(reason));
                      }
                    }}
                  >
                    撤銷
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
        <footer>
          <span />
          <button type="button" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="fin-primary"
            disabled={busy || !counts || !counts.new || counts.error > 0}
            onClick={async () => {
              if (!file) return;
              setBusy(true);
              try {
                const result = await call<{
                  imported: number;
                  skipped: number;
                }>('/import/commit', {
                  accountId,
                  csv: file.text,
                  mapping,
                  dateFormat,
                  sign,
                  fileName: file.name,
                });
                onDone(
                  `已匯入 ${result.imported} 筆，略過 ${result.skipped} 筆已存在的交易`
                );
              } catch (reason) {
                onError(message(reason));
              } finally {
                setBusy(false);
              }
            }}
          >
            匯入 {counts?.new ?? 0} 筆
          </button>
        </footer>
      </div>
    </div>
  );
}
