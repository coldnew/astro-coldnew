import { ArrowUpRight, Download, Plus, Table2, Upload, X } from 'lucide-react';
import {
  createContext,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import {
  applyView,
  display,
  type Filter,
  groupRows,
  PROPERTY_TYPES,
  type Property,
  type PropertyType,
  ROLLUP_FNS,
  type RollupFn,
  type Row,
  type Schema,
  TITLE,
  type Value,
  type View,
} from '../../lib/database-model';
import {
  BoardView,
  CalendarView,
  ChartView,
  GalleryView,
  ListView,
  TimelineView,
} from './DatabaseLayouts';
import { DatabaseSplitAdd } from './DatabaseSplitAdd';
import { DatabaseTemplateDialog } from './DatabaseTemplateDialog';

export type DatabaseRow = Row & {
  /** Formula problems, by property. */
  errors?: Record<string, string>;
  path: string;
  revision: string;
  icon?: string;
  modifiedAt: string;
};
type DatabaseOption = { id: string; title: string; workspaceId?: string };
export type DatabaseData = {
  recovery?: {
    id: string;
    label: string;
    startedAt: string;
    confirmed: number;
    prepared: number;
    targets: {
      id: string;
      path: string;
      status: 'missing' | 'written' | 'unchanged' | 'changed';
    }[];
  }[];
  /** Rows of related databases, by database ID. */
  related?: Record<string, { id: string; title: string }[]>;
  database: {
    id: string;
    title: string;
    path: string;
    revision: string;
    workspaceId: string;
  };
  schema: Schema;
  rows: DatabaseRow[];
};

/** What a database view embedded in a page needs from the app. */
export const DatabaseHost = createContext<{
  version: unknown;
  onOpenRow: (row: { path: string }) => void;
  coverUrl: (cover: string, path: string) => string | null;
  databases: DatabaseOption[];
  templates: { id: string; title: string }[];
} | null>(null);

async function post<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? '儲存失敗');
  return data;
}

/** Writes one cell; resolves to the row's new revision. */
export async function saveCell(
  row: { path: string; revision: string },
  property: string,
  value: Value
) {
  const { post: saved } = await post<{ post: { revision: string } }>(
    '/api/workspace/database/cell',
    { path: row.path, revision: row.revision, property, value }
  );
  return saved.revision;
}

/** An editor for one value, committed on change, blur or Enter. */
export function CellEditor({
  property,
  value,
  label,
  onCommit,
  choices = [],
  error,
  showReconcile = false,
}: {
  /** A computed value's problem (formulas). */
  error?: string;
  property: Property;
  value: Value;
  label: string;
  onCommit: (value: Value) => void;
  /** Rows a relation can link to. */
  choices?: { id: string; title: string }[];
  /** Real row cells may explicitly verify inverse links; default-value forms may not. */
  showReconcile?: boolean;
}) {
  const listId = useId();
  const draftValue =
    Array.isArray(value) || value === null ? '' : String(value);
  const [draft, setDraft] = useState(draftValue);
  useEffect(() => {
    setDraft(draftValue);
  }, [draftValue]);
  const commitText = () => {
    const next = draft.trim();
    if (next !== (value === null ? '' : String(value))) onCommit(next || null);
  };
  const keys = {
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Enter' && !event.nativeEvent.isComposing)
        event.currentTarget.blur();
      if (event.key === 'Escape') {
        setDraft(value === null || Array.isArray(value) ? '' : String(value));
        event.currentTarget.blur();
      }
    },
  };
  switch (property.type) {
    case 'checkbox':
      return (
        <input
          type="checkbox"
          aria-label={label}
          checked={value === true}
          onChange={(event) => onCommit(event.target.checked)}
        />
      );
    case 'date':
      return (
        <input
          type="date"
          aria-label={label}
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => onCommit(event.target.value || null)}
        />
      );
    case 'select':
    case 'status':
      return (
        <>
          <input
            aria-label={label}
            list={listId}
            value={draft}
            placeholder="—"
            className={`cms-db-choice${draft ? ' filled' : ''}`}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commitText}
            {...keys}
          />
          <datalist id={listId}>
            {(property.options ?? []).map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>
        </>
      );
    case 'rollup':
    case 'formula':
      return error ? (
        <span
          className="cms-db-readonly cms-db-formula-error"
          title={error}
          role="img"
          aria-label={`${label}：${error}`}
        >
          ⚠ {error}
        </span>
      ) : (
        <span className="cms-db-readonly">{display(value)}</span>
      );
    case 'relation': {
      const list = Array.isArray(value) ? value : [];
      const titleOf = (id: string) =>
        choices.find((choice) => choice.id === id)?.title ?? id;
      return (
        <span className="cms-db-tags">
          {list.map((item) => (
            <span key={item} className="cms-db-tag">
              {titleOf(item)}
              <button
                type="button"
                aria-label={`移除 ${titleOf(item)}`}
                onClick={() => {
                  const next = list.filter((entry) => entry !== item);
                  onCommit(next.length ? next : null);
                }}
              >
                <X size={11} aria-hidden="true" />
              </button>
            </span>
          ))}
          <input
            aria-label={label}
            list={listId}
            value={draft}
            placeholder={list.length ? '' : '—'}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => {
              const typed = draft.trim();
              setDraft('');
              // Link by title; relations only point at existing rows.
              const match = choices.find((choice) => choice.title === typed);
              if (match && !list.includes(match.id))
                onCommit([...list, match.id]);
            }}
            {...keys}
          />
          <datalist id={listId}>
            {choices
              .filter((choice) => !list.includes(choice.id))
              .map((choice) => (
                <option key={choice.id} value={choice.title} />
              ))}
          </datalist>
          {showReconcile && property.reverse && (
            <button
              type="button"
              className="cms-db-reconcile"
              aria-label={`${label}：核對雙向關聯`}
              title="依目前這一列的值核對雙向關聯"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onCommit(value)}
            >
              核對
            </button>
          )}
        </span>
      );
    }
    case 'multi_select': {
      const list = Array.isArray(value) ? value : [];
      return (
        <span className="cms-db-tags">
          {list.map((item) => (
            <span key={item} className="cms-db-tag">
              {item}
              <button
                type="button"
                aria-label={`移除 ${item}`}
                onClick={() => {
                  const next = list.filter((entry) => entry !== item);
                  onCommit(next.length ? next : null);
                }}
              >
                <X size={11} aria-hidden="true" />
              </button>
            </span>
          ))}
          <input
            aria-label={label}
            list={listId}
            value={draft}
            placeholder={list.length ? '' : '—'}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => {
              const added = draft.trim();
              setDraft('');
              if (added && !list.includes(added)) onCommit([...list, added]);
            }}
            {...keys}
          />
          <datalist id={listId}>
            {(property.options ?? [])
              .filter((option) => !list.includes(option))
              .map((option) => (
                <option key={option} value={option} />
              ))}
          </datalist>
        </span>
      );
    }
    default:
      return (
        <input
          aria-label={label}
          type={property.type === 'number' ? 'number' : 'text'}
          inputMode={property.type === 'number' ? 'decimal' : undefined}
          value={draft}
          placeholder="—"
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commitText}
          {...keys}
        />
      );
  }
}

/** Header menu: rename, change type, hide, delete. */
function PropertyHeader({
  property,
  onAction,
}: {
  property: Property;
  onAction: (action: Record<string, unknown>) => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(property.name);
  return (
    <th scope="col">
      <button
        type="button"
        className="cms-db-header"
        aria-expanded={open}
        onClick={() => {
          setName(property.name);
          setOpen((current) => !current);
        }}
      >
        {property.name}
      </button>
      {open && (
        <div
          className="cms-db-menu"
          role="group"
          aria-label={`屬性：${property.name}`}
        >
          <input
            aria-label="屬性名稱"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                !event.nativeEvent.isComposing &&
                name.trim() !== property.name
              )
                void onAction({
                  type: 'rename',
                  from: property.name,
                  to: name.trim(),
                }).then(() => setOpen(false));
              if (event.key === 'Escape') setOpen(false);
            }}
          />
          <select
            aria-label="屬性類型"
            value={property.type}
            onChange={(event) =>
              void onAction({
                type: 'update',
                name: property.name,
                propertyType: event.target.value as PropertyType,
              })
            }
          >
            {Object.entries(PROPERTY_TYPES)
              .filter(
                ([type]) =>
                  type === property.type ||
                  (type !== 'relation' &&
                    type !== 'rollup' &&
                    type !== 'formula')
              )
              .map(([type, label]) => (
                <option key={type} value={type}>
                  {label}
                </option>
              ))}
          </select>
          {property.type === 'formula' && (
            <input
              aria-label="公式內容"
              defaultValue={property.expression ?? ''}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing)
                  void onAction({
                    type: 'update',
                    name: property.name,
                    expression: event.currentTarget.value,
                  });
              }}
            />
          )}
          <button
            type="button"
            onClick={() =>
              void onAction({ type: 'hide', name: property.name }).then(() =>
                setOpen(false)
              )
            }
          >
            在此檢視隱藏
          </button>
          <button
            type="button"
            className="danger"
            onClick={() => {
              if (
                window.confirm(
                  `刪除屬性「${property.name}」？所有列的這個值都會移除（可從版本紀錄還原）。${property.type === 'relation' && property.reverse ? '另一側的欄位與值會保留，改為單向關聯。' : ''}`
                )
              )
                void onAction({ type: 'delete', name: property.name });
            }}
          >
            刪除屬性
          </button>
        </div>
      )}
    </th>
  );
}

/** The table view of a database page. */
const ROW_PAGE = 100;

/** Export the current view as CSV; import a CSV file as new rows. */
function CsvTools({
  databaseId,
  view,
  onImported,
}: {
  databaseId: string;
  view: string;
  onImported: () => Promise<void>;
}) {
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const importFile = async (chosen: File) => {
    setBusy(true);
    setError('');
    setStatus(`正在匯入 ${chosen.name}…`);
    try {
      const { post: result } = await post<{
        post: { added: number; created: string[]; skipped: string[] };
      }>('/api/workspace/database/import', {
        id: databaseId,
        csv: await chosen.text(),
      });
      setStatus(
        [
          `已匯入 ${result.added} 列`,
          result.created.length && `新增屬性：${result.created.join('、')}`,
          result.skipped.length && `略過計算欄位：${result.skipped.join('、')}`,
        ]
          .filter(Boolean)
          .join('；')
      );
      await onImported();
    } catch (reason) {
      setStatus('');
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="cms-db-csv">
      <a
        href={`/api/workspace/database/csv?id=${encodeURIComponent(databaseId)}&view=${encodeURIComponent(view)}`}
        download
        title="匯出目前檢視（篩選、排序與顯示的屬性）"
      >
        <Download size={14} aria-hidden="true" /> 匯出 CSV
      </a>
      <button
        type="button"
        disabled={busy}
        title="每一列成為一個新頁面；未知欄位會新增為屬性"
        onClick={() => file.current?.click()}
      >
        <Upload size={14} aria-hidden="true" /> 匯入 CSV
      </button>
      <input
        ref={file}
        type="file"
        accept=".csv,text/csv"
        aria-label="選擇 CSV 檔案"
        hidden
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          event.target.value = '';
          if (chosen) void importFile(chosen);
        }}
      />
      {status && <span role="status">{status}</span>}
      {error && (
        <span className="cms-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export function DatabaseTable({
  data,
  view,
  rows,
  onReload,
  onOpenRow,
  onViewChange,
  newRowValues,
  databases = [],
  onManageTemplates,
}: {
  /** Databases a relation can point to. */
  databases?: DatabaseOption[];
  data: DatabaseData;
  view: View;
  rows: DatabaseRow[];
  /** Values a new row starts with, e.g. its group. */
  newRowValues?: Record<string, Value>;
  onReload: () => Promise<void>;
  onOpenRow: (row: DatabaseRow) => void;
  onViewChange: (view: View) => Promise<void>;
  onManageTemplates?: () => void;
}) {
  const [error, setError] = useState('');
  // Large tables render a page at a time, like Notion's "load more".
  const [limit, setLimit] = useState(ROW_PAGE);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<PropertyType>('text');
  const [relationTarget, setRelationTarget] = useState('');
  const [twoWay, setTwoWay] = useState(true);
  const targetWorkspace = databases.find(
    (item) => item.id === relationTarget
  )?.workspaceId;
  const crossWorkspaceRelation = Boolean(
    targetWorkspace && targetWorkspace !== data.database.workspaceId
  );
  const [rollupRelation, setRollupRelation] = useState('');
  const [rollupTarget, setRollupTarget] = useState('');
  const [rollupFn, setRollupFn] = useState<RollupFn>('count');
  const [formula, setFormula] = useState('');
  const [targetProperties, setTargetProperties] = useState<string[]>([]);
  useEffect(() => {
    // A rollup can read any property of the related database.
    const database = data.schema.properties.find(
      (property) => property.name === rollupRelation
    )?.database;
    if (!database) return setTargetProperties([]);
    fetch(`/api/workspace/database?id=${encodeURIComponent(database)}`, {
      cache: 'no-store',
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((other) =>
        setTargetProperties(
          (other?.schema.properties ?? []).map(
            (property: Property) => property.name
          )
        )
      )
      .catch(() => setTargetProperties([]));
  }, [rollupRelation, data.schema.properties]);
  const shown = data.schema.properties.filter(
    (property) => !(view.hidden ?? []).includes(property.name)
  );
  /** Runs a change and reloads; resolves to whether it worked. */
  const run = async (task: () => Promise<unknown>) => {
    setError('');
    try {
      await task();
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      return false;
    } finally {
      await onReload();
    }
  };
  const schemaAction = (action: Record<string, unknown>) => {
    if (action.type === 'hide')
      return run(() =>
        onViewChange({
          ...view,
          hidden: [...(view.hidden ?? []), String(action.name)],
        })
      );
    return run(() =>
      post('/api/workspace/database/schema', { id: data.database.id, action })
    );
  };
  const commit = (row: DatabaseRow, property: string, value: Value) =>
    run(() => saveCell(row, property, value));
  return (
    <div className="cms-db-table-wrap">
      <table className="cms-db-table">
        <thead>
          <tr>
            <th scope="col" className="cms-db-title-col">
              {TITLE}
            </th>
            {shown.map((property) => (
              <PropertyHeader
                key={property.name}
                property={property}
                onAction={schemaAction}
              />
            ))}
            <th scope="col" className="cms-db-add-col">
              <button
                type="button"
                aria-label="新增屬性"
                aria-expanded={adding}
                onClick={() => setAdding((current) => !current)}
              >
                <Plus size={14} aria-hidden="true" />
              </button>
              {adding && (
                <form
                  className="cms-db-menu"
                  aria-label="新增屬性"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!newName.trim()) return;
                    void schemaAction({
                      type: 'add',
                      property: {
                        name: newName.trim(),
                        type: newType,
                        ...(newType === 'relation'
                          ? {
                              database: relationTarget,
                              twoWay: twoWay && !crossWorkspaceRelation,
                            }
                          : {}),
                        ...(newType === 'formula'
                          ? { expression: formula }
                          : {}),
                        ...(newType === 'rollup'
                          ? {
                              relation: rollupRelation,
                              target: rollupTarget,
                              fn: rollupFn,
                            }
                          : {}),
                      },
                    }).then((ok) => {
                      // A refused property keeps the form, so it can be fixed.
                      if (!ok) return;
                      setAdding(false);
                      setNewName('');
                      setFormula('');
                    });
                  }}
                >
                  <input
                    aria-label="新屬性名稱"
                    placeholder="屬性名稱"
                    value={newName}
                    onChange={(event) => setNewName(event.target.value)}
                  />
                  <select
                    aria-label="新屬性類型"
                    value={newType}
                    onChange={(event) =>
                      setNewType(event.target.value as PropertyType)
                    }
                  >
                    {Object.entries(PROPERTY_TYPES).map(([type, label]) => (
                      <option key={type} value={type}>
                        {label}
                      </option>
                    ))}
                  </select>
                  {newType === 'relation' && (
                    <>
                      <select
                        aria-label="關聯到資料庫"
                        value={relationTarget}
                        onChange={(event) =>
                          setRelationTarget(event.target.value)
                        }
                      >
                        <option value="">選擇資料庫…</option>
                        {databases.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.title}
                          </option>
                        ))}
                      </select>
                      <label className="cms-db-check">
                        <input
                          type="checkbox"
                          checked={twoWay && !crossWorkspaceRelation}
                          disabled={crossWorkspaceRelation}
                          onChange={(event) => setTwoWay(event.target.checked)}
                        />
                        雙向（對方也顯示此關聯）
                      </label>
                      {crossWorkspaceRelation && (
                        <small>
                          跨工作區僅支援單向關聯，不修改對方的資料庫。
                        </small>
                      )}
                    </>
                  )}
                  {newType === 'formula' && (
                    <input
                      aria-label="公式"
                      placeholder='prop("價格") * prop("數量")'
                      value={formula}
                      onChange={(event) => setFormula(event.target.value)}
                    />
                  )}
                  {newType === 'rollup' && (
                    <>
                      <select
                        aria-label="彙總的關聯"
                        value={rollupRelation}
                        onChange={(event) => {
                          setRollupRelation(event.target.value);
                          setRollupTarget('');
                        }}
                      >
                        <option value="">選擇關聯…</option>
                        {data.schema.properties
                          .filter((property) => property.type === 'relation')
                          .map((property) => (
                            <option key={property.name}>{property.name}</option>
                          ))}
                      </select>
                      <select
                        aria-label="彙總的屬性"
                        value={rollupTarget}
                        onChange={(event) =>
                          setRollupTarget(event.target.value)
                        }
                      >
                        <option value="">名稱</option>
                        {targetProperties.map((name) => (
                          <option key={name}>{name}</option>
                        ))}
                      </select>
                      <select
                        aria-label="彙總方式"
                        value={rollupFn}
                        onChange={(event) =>
                          setRollupFn(event.target.value as RollupFn)
                        }
                      >
                        {Object.entries(ROLLUP_FNS).map(([fn, label]) => (
                          <option key={fn} value={fn}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </>
                  )}
                  <button
                    type="submit"
                    disabled={
                      (newType === 'relation' && !relationTarget) ||
                      (newType === 'rollup' && !rollupRelation)
                    }
                  >
                    新增
                  </button>
                </form>
              )}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, limit).map((row) => (
            <tr key={row.id}>
              <th scope="row" className="cms-db-title-col">
                <span className="cms-db-title-cell">
                  <CellEditor
                    property={{ name: TITLE, type: 'text' }}
                    value={row.title}
                    label={`${row.title}：${TITLE}`}
                    onCommit={(value) => void commit(row, TITLE, value)}
                  />
                  <button
                    type="button"
                    className="cms-db-open"
                    aria-label={`開啟 ${row.title}`}
                    onClick={() => onOpenRow(row)}
                  >
                    <ArrowUpRight size={13} aria-hidden="true" />
                    開啟
                  </button>
                </span>
              </th>
              {shown.map((property) => (
                <td key={property.name} data-type={property.type}>
                  <CellEditor
                    property={property}
                    choices={data.related?.[property.database ?? '']}
                    error={row.errors?.[property.name]}
                    value={row.values[property.name] ?? null}
                    label={`${row.title}：${property.name}`}
                    showReconcile
                    onCommit={(value) => void commit(row, property.name, value)}
                  />
                </td>
              ))}
              <td />
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > limit && (
        <button
          type="button"
          className="cms-db-show-hidden"
          onClick={() => setLimit((current) => current + ROW_PAGE)}
        >
          再顯示 {Math.min(ROW_PAGE, rows.length - limit)} 筆（還有{' '}
          {rows.length - limit} 筆）
        </button>
      )}
      <DatabaseSplitAdd
        templates={data.schema.templates}
        variant="subtle"
        defaultValues={newRowValues}
        onAddRow={(values, templateId) =>
          void run(() => {
            // The new row comes last; keep it on screen.
            setLimit((current) => Math.max(current, rows.length + 1));
            return post('/api/workspace/database/row', {
              id: data.database.id,
              values: values ?? newRowValues ?? {},
              templateId,
            });
          })
        }
        onManageTemplates={onManageTemplates}
      />
      <span className="cms-db-count">{rows.length} 筆</span>
      {(view.hidden ?? []).length > 0 && (
        <button
          type="button"
          className="cms-db-show-hidden"
          onClick={() => void run(() => onViewChange({ ...view, hidden: [] }))}
        >
          顯示 {(view.hidden ?? []).length} 個隱藏的屬性
        </button>
      )}
      {error && (
        <p className="cms-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

const OPS: [Filter['op'], string][] = [
  ['is', '是'],
  ['is_not', '不是'],
  ['contains', '包含'],
  ['empty', '是空的'],
  ['not_empty', '不是空的'],
  ['before', '早於／小於'],
  ['after', '晚於／大於'],
  ['checked', '已勾選'],
  ['unchecked', '未勾選'],
];
const NO_VALUE = new Set(['empty', 'not_empty', 'checked', 'unchecked']);

/** Filter, sort and group of one view; changes are saved with the database. */
function ViewSettings({
  view: saved,
  schema,
  onChange: save,
}: {
  view: View;
  schema: Schema;
  onChange: (view: View) => Promise<unknown>;
}) {
  // Quick successive edits build on the latest draft; reloads that arrive
  // while saves are still pending must not roll it back.
  const [view, setView] = useState(saved);
  const pending = useRef(0);
  const savedKey = JSON.stringify(saved);
  // biome-ignore lint/correctness/useExhaustiveDependencies: compare by content
  useEffect(() => {
    if (!pending.current) setView(saved);
  }, [savedKey]);
  const onChange = (next: View) => {
    setView(next);
    pending.current++;
    void save(next).finally(() => {
      pending.current--;
    });
  };
  const [open, setOpen] = useState<'' | 'filter' | 'sort' | 'group'>('');
  const names = [TITLE, ...schema.properties.map((property) => property.name)];
  const filters = view.filter ?? [];
  const sorts = view.sort ?? [];
  const toggle = (panel: typeof open) =>
    setOpen((current) => (current === panel ? '' : panel));
  const setFilter = (index: number, change: Partial<Filter>) => {
    const next = [...filters];
    next[index] = { ...next[index], ...change };
    onChange({ ...view, filter: next });
  };
  const setSort = (
    index: number,
    change: Partial<{ property: string; direction: 'asc' | 'desc' }>
  ) => {
    const next = [...sorts];
    next[index] = { ...next[index], ...change };
    onChange({ ...view, sort: next });
  };
  return (
    <div className="cms-db-settings">
      <select
        aria-label="版面"
        value={view.type}
        onChange={(event) =>
          onChange({ ...view, type: event.target.value as View['type'] })
        }
      >
        <option value="table">表格</option>
        <option value="board">看板</option>
        <option value="list">清單</option>
        <option value="gallery">圖庫</option>
        <option value="calendar">日曆</option>
        <option value="timeline">時間軸</option>
        <option value="chart">圖表</option>
      </select>
      {view.type === 'timeline' && (
        <>
          <select
            aria-label="開始日期"
            value={view.date ?? ''}
            onChange={(event) =>
              onChange({ ...view, date: event.target.value })
            }
          >
            {schema.properties
              .filter((property) => property.type === 'date')
              .map((property) => (
                <option key={property.name}>{property.name}</option>
              ))}
          </select>
          <select
            aria-label="結束日期"
            value={view.end ?? ''}
            onChange={(event) => {
              const next = { ...view };
              if (event.target.value) next.end = event.target.value;
              else delete next.end;
              onChange(next);
            }}
          >
            <option value="">（單日）</option>
            {schema.properties
              .filter((property) => property.type === 'date')
              .map((property) => (
                <option key={property.name}>{property.name}</option>
              ))}
          </select>
        </>
      )}
      {view.type === 'chart' && (
        <select
          aria-label="圖表數值"
          value={view.sum ?? ''}
          onChange={(event) => {
            const next = { ...view };
            if (event.target.value) next.sum = event.target.value;
            else delete next.sum;
            onChange(next);
          }}
        >
          <option value="">筆數</option>
          {schema.properties
            .filter((property) => property.type === 'number')
            .map((property) => (
              <option key={property.name} value={property.name}>
                加總 {property.name}
              </option>
            ))}
        </select>
      )}
      {view.type === 'calendar' && (
        <select
          aria-label="日曆依據"
          value={view.date ?? ''}
          onChange={(event) => onChange({ ...view, date: event.target.value })}
        >
          {schema.properties
            .filter((property) => property.type === 'date')
            .map((property) => (
              <option key={property.name}>{property.name}</option>
            ))}
        </select>
      )}
      <button
        type="button"
        aria-expanded={open === 'filter'}
        onClick={() => toggle('filter')}
      >
        篩選{filters.length ? ` ${filters.length}` : ''}
      </button>
      <button
        type="button"
        aria-expanded={open === 'sort'}
        onClick={() => toggle('sort')}
      >
        排序{sorts.length ? ` ${sorts.length}` : ''}
      </button>
      <button
        type="button"
        aria-expanded={open === 'group'}
        onClick={() => toggle('group')}
      >
        {view.type === 'board'
          ? '欄位依據'
          : view.type === 'chart'
            ? '圖表分組'
            : '分組'}
        {view.groupBy ? `：${view.groupBy}` : ''}
      </button>
      {open === 'filter' && (
        <div
          className="cms-db-menu cms-db-panel"
          role="group"
          aria-label="篩選"
        >
          {filters.length > 1 && (
            <select
              aria-label="符合條件"
              value={view.match ?? 'all'}
              onChange={(event) =>
                onChange({
                  ...view,
                  match: event.target.value as 'all' | 'any',
                })
              }
            >
              <option value="all">符合全部條件</option>
              <option value="any">符合任一條件</option>
            </select>
          )}
          {filters.map((filter, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: filters are edited in place
            <div key={index} className="cms-db-rule">
              <select
                aria-label={`條件 ${index + 1} 屬性`}
                value={filter.property}
                onChange={(event) =>
                  setFilter(index, { property: event.target.value })
                }
              >
                {names.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
              <select
                aria-label={`條件 ${index + 1} 運算`}
                value={filter.op}
                onChange={(event) =>
                  setFilter(index, { op: event.target.value as Filter['op'] })
                }
              >
                {OPS.map(([op, label]) => (
                  <option key={op} value={op}>
                    {label}
                  </option>
                ))}
              </select>
              {!NO_VALUE.has(filter.op) && (
                <input
                  aria-label={`條件 ${index + 1} 值`}
                  defaultValue={filter.value ?? ''}
                  onBlur={(event) => {
                    if (event.target.value !== (filter.value ?? ''))
                      setFilter(index, { value: event.target.value });
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.nativeEvent.isComposing)
                      event.currentTarget.blur();
                  }}
                />
              )}
              <button
                type="button"
                aria-label={`移除條件 ${index + 1}`}
                onClick={() =>
                  onChange({
                    ...view,
                    filter: filters.filter((_, i) => i !== index),
                  })
                }
              >
                <X size={13} aria-hidden="true" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              onChange({
                ...view,
                filter: [
                  ...filters,
                  { property: names[1] ?? TITLE, op: 'is', value: '' },
                ],
              })
            }
          >
            <Plus size={13} aria-hidden="true" /> 新增條件
          </button>
        </div>
      )}
      {open === 'sort' && (
        <div
          className="cms-db-menu cms-db-panel"
          role="group"
          aria-label="排序"
        >
          {sorts.map((sort, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: sorts are edited in place
            <div key={index} className="cms-db-rule">
              <select
                aria-label={`排序 ${index + 1} 屬性`}
                value={sort.property}
                onChange={(event) =>
                  setSort(index, { property: event.target.value })
                }
              >
                {names.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
              <select
                aria-label={`排序 ${index + 1} 方向`}
                value={sort.direction}
                onChange={(event) =>
                  setSort(index, {
                    direction: event.target.value as 'asc' | 'desc',
                  })
                }
              >
                <option value="asc">遞增</option>
                <option value="desc">遞減</option>
              </select>
              <button
                type="button"
                aria-label={`移除排序 ${index + 1}`}
                onClick={() =>
                  onChange({
                    ...view,
                    sort: sorts.filter((_, i) => i !== index),
                  })
                }
              >
                <X size={13} aria-hidden="true" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              onChange({
                ...view,
                sort: [...sorts, { property: names[0], direction: 'asc' }],
              })
            }
          >
            <Plus size={13} aria-hidden="true" /> 新增排序
          </button>
        </div>
      )}
      {open === 'group' && (
        <div
          className="cms-db-menu cms-db-panel"
          role="group"
          aria-label="分組"
        >
          <select
            aria-label="分組依據"
            value={view.groupBy ?? ''}
            onChange={(event) => {
              const next = { ...view };
              if (event.target.value) next.groupBy = event.target.value;
              else delete next.groupBy;
              onChange(next);
            }}
          >
            <option value="">不分組</option>
            {schema.properties.map((property) => (
              <option key={property.name}>{property.name}</option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}

/** Values and template new rows start with (`database.defaults`, `rowTemplate`). */
function RowDefaults({
  schema,
  templates,
  related,
  onSave,
}: {
  schema: Schema;
  templates: { id: string; title: string }[];
  related: Record<string, { id: string; title: string }[]>;
  onSave: (
    defaults: Record<string, Value>,
    rowTemplate: string
  ) => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  // Edits build on a local draft; reloads while a save is pending keep it.
  const saved = {
    defaults: schema.defaults ?? {},
    rowTemplate: schema.rowTemplate ?? '',
  };
  const [draft, setDraft] = useState(saved);
  const pending = useRef(0);
  const savedKey = JSON.stringify(saved);
  // biome-ignore lint/correctness/useExhaustiveDependencies: compare by content
  useEffect(() => {
    if (!pending.current) setDraft(saved);
  }, [savedKey]);
  const save = (next: typeof draft) => {
    setDraft(next);
    pending.current++;
    void onSave(next.defaults, next.rowTemplate).finally(() => {
      pending.current--;
    });
  };
  const defaults = draft.defaults;
  const set = (name: string, value: Value) => {
    const next = { ...defaults };
    if (value === null) delete next[name];
    else next[name] = value;
    save({ ...draft, defaults: next });
  };
  return (
    <div className="cms-db-settings">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        新列設定
      </button>
      {open && (
        <div
          className="cms-db-menu cms-db-panel"
          role="group"
          aria-label="新列設定"
        >
          <label>
            新列範本
            <select
              aria-label="新列範本"
              value={draft.rowTemplate}
              onChange={(event) =>
                save({ ...draft, rowTemplate: event.target.value })
              }
            >
              <option value="">（空白）</option>
              {templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.title}
                </option>
              ))}
            </select>
          </label>
          <p className="cms-db-hint">預設值</p>
          <dl className="cms-db-defaults">
            {schema.properties
              .filter((property) => property.type !== 'rollup')
              .map((property) => (
                <div key={property.name}>
                  <dt>{property.name}</dt>
                  <dd>
                    <CellEditor
                      property={property}
                      choices={related[property.database ?? '']}
                      value={defaults[property.name] ?? null}
                      label={`預設值：${property.name}`}
                      onCommit={(value) => set(property.name, value)}
                    />
                  </dd>
                </div>
              ))}
          </dl>
        </div>
      )}
    </div>
  );
}

/** A database page: its views over its child rows. */
export function DatabaseView({
  databaseId,
  version,
  onOpenRow,
  coverUrl,
  databases = [],
  templates = [],
  initialView,
  onViewSelect,
}: {
  /** Start on the view with this name (linked views). */
  initialView?: string;
  onViewSelect?: (name: string) => void;
  /** Databases a relation can point to, and pages new rows can start from. */
  databases?: DatabaseOption[];
  templates?: { id: string; title: string }[];
  /** URL of a row's cover image (relative to the row page). */
  coverUrl?: (cover: string, path: string) => string | null;
  databaseId: string;
  /** Changes when pages change, so the table follows edits elsewhere. */
  version: unknown;
  onOpenRow: (row: DatabaseRow) => void;
}) {
  const [data, setData] = useState<DatabaseData>();
  const [error, setError] = useState('');
  const [viewIndex, setViewIndex] = useState(0);
  const [templateDialogOpen, setTemplateDialogOpen] = useState(false);
  const load = useCallback(async () => {
    const response = await fetch(
      `/api/workspace/database?id=${encodeURIComponent(databaseId)}`,
      { cache: 'no-store' }
    );
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error ?? '無法讀取資料庫');
    setData(payload);
  }, [databaseId]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new version means pages changed
  useEffect(() => {
    load().catch((reason) => setError(reason.message));
  }, [load, version]);
  // A linked view opens on its saved view once the data first arrives.
  const appliedView = useRef(false);
  useEffect(() => {
    if (appliedView.current || !data || !initialView) return;
    appliedView.current = true;
    const index = data.schema.views.findIndex(
      (view) => view.name === initialView
    );
    if (index >= 0) setViewIndex(index);
  }, [data, initialView]);
  if (error && !data) return <p className="cms-error">{error}</p>;
  if (!data) return null;
  const view =
    data.schema.views[Math.min(viewIndex, data.schema.views.length - 1)];
  const changeView = async (next: View) => {
    const views = data.schema.views.map((item, index) =>
      index === Math.min(viewIndex, data.schema.views.length - 1) ? next : item
    );
    await post('/api/workspace/database/schema', {
      id: data.database.id,
      action: { type: 'views', views },
    });
  };
  const index = Math.min(viewIndex, data.schema.views.length - 1);
  const saveViews = async (views: View[]) => {
    setError('');
    try {
      await post('/api/workspace/database/schema', {
        id: data.database.id,
        action: { type: 'views', views },
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
    await load().catch(() => {});
  };
  const shown = applyView(data.rows, view, data.schema) as DatabaseRow[];
  const groups =
    view.type === 'table' && view.groupBy
      ? groupRows(shown, data.schema, view.groupBy)
      : null;
  const setValue = (
    row: { path: string; revision: string },
    property: string,
    value: Value
  ) =>
    void (async () => {
      setError('');
      try {
        await saveCell(row, property, value);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : String(reason));
      }
      await load().catch(() => {});
    })();
  const addRow = (values: Record<string, Value>, templateId?: string) =>
    void (async () => {
      setError('');
      try {
        await post('/api/workspace/database/row', {
          id: data.database.id,
          values,
          templateId,
        });
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : String(reason));
      }
      await load().catch(() => {});
    })();
  const layout = {
    schema: data.schema,
    view,
    rows: shown,
    onOpenRow: (row: { id: string }) => {
      const full = data.rows.find((item) => item.id === row.id);
      if (full) onOpenRow(full);
    },
    onSetValue: setValue,
    onAddRow: addRow,
  };
  return (
    <section className="cms-db" aria-label={`資料庫：${data.database.title}`}>
      {!!data.recovery?.length && (
        <aside className="cms-db-recovery" aria-label="待核對的資料庫操作">
          <p role="status">
            有操作尚未確認全部完成。請先備份並核對下列來源；不要直接重送舊操作。執行中的操作也可能暫時列在這裡。
          </p>
          {data.recovery.map((operation) => (
            <details key={operation.id}>
              <summary>
                {operation.label}（已確認 {operation.confirmed}／已準備{' '}
                {operation.prepared} 次寫入）
              </summary>
              <p>
                開始時間：{operation.startedAt}
                。寫入次數不代表整項操作進度；未準備的來源仍須核對。
              </p>
              <ul>
                {operation.targets.map((target) => (
                  <li key={target.id}>
                    <button
                      type="button"
                      disabled={!data.rows.some((row) => row.id === target.id)}
                      onClick={() => {
                        const row = data.rows.find(
                          (row) => row.id === target.id
                        );
                        if (row) onOpenRow(row);
                      }}
                    >
                      {target.path}
                    </button>
                    {'：'}
                    {
                      {
                        written: '目前符合最後預期版本',
                        unchanged: '目前符合寫入前版本',
                        changed: '已有其他變更，請人工核對',
                        missing: '目前找不到來源',
                      }[target.status]
                    }
                  </li>
                ))}
              </ul>
              <p>
                雙向關聯可在核對目前值後使用「核對雙向關聯」。結構改名或刪除請逐一核對欄位、資料列與反向欄位；停止追蹤不會修復或回復資料。
              </p>
              <button
                type="button"
                onClick={() => {
                  if (
                    !window.confirm(
                      '已備份並核對這份紀錄涉及的來源？停止追蹤只保留稽核紀錄，不代表資料已修復。'
                    )
                  )
                    return;
                  void post('/api/workspace/database/review', {
                    id: data.database.id,
                    operationId: operation.id,
                  })
                    .then(load)
                    .catch((reason) => setError(reason.message));
                }}
              >
                已核對，停止追蹤
              </button>
            </details>
          ))}
        </aside>
      )}
      <div className="cms-db-bar">
        <div className="cms-db-views" role="tablist" aria-label="檢視">
          {data.schema.views.map((item, position) => (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: view names may repeat; views are edited in place
              key={`${item.name}-${position}`}
              type="button"
              role="tab"
              aria-selected={position === index}
              title="雙擊改名"
              onClick={() => {
                setViewIndex(position);
                onViewSelect?.(item.name);
              }}
              onDoubleClick={() => {
                const name = window.prompt('檢視名稱', item.name)?.trim();
                if (name)
                  void saveViews(
                    data.schema.views.map((entry, i) =>
                      i === position ? { ...entry, name } : entry
                    )
                  );
              }}
            >
              <Table2 size={14} aria-hidden="true" />
              {item.name}
            </button>
          ))}
          <button
            type="button"
            aria-label="新增檢視"
            title="新增檢視（複製目前的設定）"
            onClick={() => {
              const name = window
                .prompt('新檢視名稱', `${view.name} 2`)
                ?.trim();
              if (!name) return;
              void saveViews([...data.schema.views, { ...view, name }]).then(
                () => setViewIndex(data.schema.views.length)
              );
            }}
          >
            <Plus size={14} aria-hidden="true" />
          </button>
          {data.schema.views.length > 1 && (
            <button
              type="button"
              aria-label="刪除此檢視"
              title="刪除此檢視"
              onClick={() => {
                if (!window.confirm(`刪除檢視「${view.name}」？`)) return;
                void saveViews(
                  data.schema.views.filter((_, i) => i !== index)
                ).then(() => setViewIndex(0));
              }}
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>
        <ViewSettings
          view={view}
          schema={data.schema}
          onChange={(next) => changeView(next).then(load)}
        />
        <RowDefaults
          schema={data.schema}
          templates={templates}
          related={data.related ?? {}}
          onSave={(defaults, rowTemplate) =>
            post('/api/workspace/database/schema', {
              id: data.database.id,
              action: {
                type: 'settings',
                defaults,
                rowTemplate,
                templates: data.schema.templates,
              },
            }).then(load)
          }
        />
        <CsvTools
          databaseId={data.database.id}
          view={view.name}
          onImported={load}
        />
        <DatabaseSplitAdd
          templates={data.schema.templates}
          onAddRow={(_values, templateId) => addRow({}, templateId)}
          onManageTemplates={() => setTemplateDialogOpen(true)}
        />
      </div>
      {view.type === 'board' ? (
        <BoardView {...layout} />
      ) : view.type === 'list' ? (
        <ListView {...layout} />
      ) : view.type === 'gallery' ? (
        <GalleryView
          {...layout}
          coverUrl={(row) =>
            row.cover && coverUrl ? coverUrl(row.cover, row.path) : null
          }
        />
      ) : view.type === 'calendar' ? (
        <CalendarView {...layout} />
      ) : view.type === 'timeline' ? (
        <TimelineView {...layout} />
      ) : view.type === 'chart' ? (
        <ChartView {...layout} />
      ) : groups ? (
        groups
          .filter((group) => group.key || group.rows.length)
          .map((group) => (
            <section
              key={group.key || 'none'}
              className="cms-db-group"
              aria-label={`分組：${group.key || `沒有${view.groupBy}`}`}
            >
              <h3>
                {group.key || `沒有${view.groupBy}`}
                <small>{group.rows.length}</small>
              </h3>
              <DatabaseTable
                data={data}
                view={view}
                rows={group.rows as DatabaseRow[]}
                onReload={load}
                onOpenRow={onOpenRow}
                onViewChange={changeView}
                databases={databases}
                onManageTemplates={() => setTemplateDialogOpen(true)}
                newRowValues={
                  group.key && view.groupBy
                    ? { [view.groupBy]: group.key }
                    : undefined
                }
              />
            </section>
          ))
      ) : (
        <DatabaseTable
          data={data}
          view={view}
          rows={shown}
          onReload={load}
          onOpenRow={onOpenRow}
          onViewChange={changeView}
          databases={databases}
          onManageTemplates={() => setTemplateDialogOpen(true)}
        />
      )}
      {error && (
        <p className="cms-error" role="alert">
          {error}
        </p>
      )}
      <DatabaseTemplateDialog
        isOpen={templateDialogOpen}
        databaseId={data.database.id}
        databaseTitle={data.database.title}
        schema={data.schema}
        onClose={() => setTemplateDialogOpen(false)}
        onSave={async (nextTemplates) => {
          await post('/api/workspace/database/schema', {
            id: data.database.id,
            action: {
              type: 'settings',
              defaults: data.schema.defaults,
              rowTemplate: data.schema.rowTemplate,
              templates: nextTemplates,
            },
          });
          await load();
        }}
      />
    </section>
  );
}

/**
 * Property values of a row page, shown under its title. Unsaved body edits
 * are saved first so the cell write and the editor never race.
 */
export function RowProperties({
  databaseId,
  pageId,
  version,
  revision,
  beforeWrite,
  onSaved,
}: {
  databaseId: string;
  pageId: string;
  version: unknown;
  /** The open page's current revision. */
  revision: () => string | undefined;
  beforeWrite: () => Promise<void>;
  onSaved: (revision: string) => void;
}) {
  const [data, setData] = useState<DatabaseData>();
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const response = await fetch(
      `/api/workspace/database?id=${encodeURIComponent(databaseId)}`,
      { cache: 'no-store' }
    );
    if (!response.ok) return setData(undefined);
    setData(await response.json());
  }, [databaseId]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new version means pages changed
  useEffect(() => {
    void load();
  }, [load, version]);
  const row = data?.rows.find((item) => item.id === pageId);
  if (!data || !row) return null;
  return (
    <section className="cms-row-properties" aria-label="屬性">
      <dl>
        {data.schema.properties.map((property) => (
          <div key={property.name}>
            <dt>{property.name}</dt>
            <dd data-type={property.type}>
              <CellEditor
                property={property}
                choices={data.related?.[property.database ?? '']}
                value={row.values[property.name] ?? null}
                label={property.name}
                showReconcile
                onCommit={(value) =>
                  void (async () => {
                    setError('');
                    try {
                      await beforeWrite();
                      const next = await saveCell(
                        {
                          path: row.path,
                          revision: revision() ?? row.revision,
                        },
                        property.name,
                        value
                      );
                      onSaved(next);
                    } catch (reason) {
                      setError(
                        reason instanceof Error
                          ? reason.message
                          : String(reason)
                      );
                    } finally {
                      await load();
                    }
                  })()
                }
              />
            </dd>
          </div>
        ))}
      </dl>
      <p className="cms-row-source">來自資料庫「{data.database.title}」</p>
      {error && (
        <p className="cms-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
