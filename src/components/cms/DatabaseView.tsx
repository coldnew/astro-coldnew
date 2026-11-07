import { ArrowUpRight, Plus, Table2, X } from 'lucide-react';
import { useCallback, useEffect, useId, useState } from 'react';
import {
  PROPERTY_TYPES,
  type Property,
  type PropertyType,
  type Row,
  type Schema,
  TITLE,
  type Value,
  type View,
} from '../../lib/database-model';

export type DatabaseRow = Row & {
  path: string;
  revision: string;
  icon?: string;
  modifiedAt: string;
};
export type DatabaseData = {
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
}: {
  property: Property;
  value: Value;
  label: string;
  onCommit: (value: Value) => void;
}) {
  const listId = useId();
  const [draft, setDraft] = useState(
    Array.isArray(value) ? '' : value === null ? '' : String(value)
  );
  useEffect(() => {
    setDraft(Array.isArray(value) ? '' : value === null ? '' : String(value));
  }, [value]);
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
    case 'multi_select':
    case 'relation': {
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
  onAction: (action: Record<string, unknown>) => Promise<void>;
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
            {Object.entries(PROPERTY_TYPES).map(([type, label]) => (
              <option key={type} value={type}>
                {label}
              </option>
            ))}
          </select>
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
                  `刪除屬性「${property.name}」？所有列的這個值都會移除（可從版本紀錄還原）。`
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
export function DatabaseTable({
  data,
  view,
  rows,
  onReload,
  onOpenRow,
  onViewChange,
}: {
  data: DatabaseData;
  view: View;
  rows: DatabaseRow[];
  onReload: () => Promise<void>;
  onOpenRow: (row: DatabaseRow) => void;
  onViewChange: (view: View) => Promise<void>;
}) {
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<PropertyType>('text');
  const shown = data.schema.properties.filter(
    (property) => !(view.hidden ?? []).includes(property.name)
  );
  const run = async (task: () => Promise<unknown>) => {
    setError('');
    try {
      await task();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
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
                      property: { name: newName.trim(), type: newType },
                    }).then(() => {
                      setAdding(false);
                      setNewName('');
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
                  <button type="submit">新增</button>
                </form>
              )}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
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
                    value={row.values[property.name] ?? null}
                    label={`${row.title}：${property.name}`}
                    onCommit={(value) => void commit(row, property.name, value)}
                  />
                </td>
              ))}
              <td />
            </tr>
          ))}
        </tbody>
      </table>
      <button
        type="button"
        className="cms-db-new-row"
        onClick={() =>
          void run(() =>
            post('/api/workspace/database/row', { id: data.database.id })
          )
        }
      >
        <Plus size={14} aria-hidden="true" /> 新增
      </button>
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

/** A database page: its views over its child rows. */
export function DatabaseView({
  databaseId,
  version,
  onOpenRow,
}: {
  databaseId: string;
  /** Changes when pages change, so the table follows edits elsewhere. */
  version: unknown;
  onOpenRow: (row: DatabaseRow) => void;
}) {
  const [data, setData] = useState<DatabaseData>();
  const [error, setError] = useState('');
  const [viewIndex, setViewIndex] = useState(0);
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
  if (error) return <p className="cms-error">{error}</p>;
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
  return (
    <section className="cms-db" aria-label={`資料庫：${data.database.title}`}>
      <div className="cms-db-views" role="tablist" aria-label="檢視">
        {data.schema.views.map((item, index) => (
          <button
            // biome-ignore lint/suspicious/noArrayIndexKey: view names may repeat; views are edited in place
            key={`${item.name}-${index}`}
            type="button"
            role="tab"
            aria-selected={item === view}
            onClick={() => setViewIndex(index)}
          >
            <Table2 size={14} aria-hidden="true" />
            {item.name}
          </button>
        ))}
      </div>
      <DatabaseTable
        data={data}
        view={view}
        rows={data.rows}
        onReload={load}
        onOpenRow={onOpenRow}
        onViewChange={changeView}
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
                value={row.values[property.name] ?? null}
                label={property.name}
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
