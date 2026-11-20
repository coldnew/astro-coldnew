import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { type DragEvent, useState } from 'react';
import {
  chartBars,
  display,
  groupRows,
  type Property,
  type Schema,
  type Value,
  type View,
} from '../../lib/database-model';
import { dayString } from '../../lib/date-mention';
import { monthGrid, shiftMonth } from './MiniCalendar';

type LayoutRow = {
  id: string;
  title: string;
  path: string;
  revision: string;
  icon?: string;
  cover?: string;
  values: Record<string, Value>;
};
type Props = {
  schema: Schema;
  view: View;
  rows: LayoutRow[];
  onOpenRow: (row: LayoutRow) => void;
  onSetValue: (row: LayoutRow, property: string, value: Value) => void;
  onAddRow: (values: Record<string, Value>, templateId?: string) => void;
};

/** The few properties a card shows: the view's visible ones, minus the grouping. */
const cardProperties = (schema: Schema, view: View, skip?: string) =>
  schema.properties
    .filter(
      (property) =>
        property.name !== skip && !(view.hidden ?? []).includes(property.name)
    )
    .slice(0, 3);

function CardValues({
  row,
  properties,
}: {
  row: LayoutRow;
  properties: Property[];
}) {
  const shown = properties.filter((property) =>
    display(row.values[property.name] ?? null)
  );
  if (!shown.length) return null;
  return (
    <dl className="cms-db-card-values">
      {shown.map((property) => (
        <div key={property.name}>
          <dt>{property.name}</dt>
          <dd>{display(row.values[property.name] ?? null)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The property a board groups by: the view's, or the first select/status. */
export function boardProperty(schema: Schema, view: View) {
  return (
    schema.properties.find((property) => property.name === view.groupBy) ??
    schema.properties.find((property) => property.type === 'status') ??
    schema.properties.find((property) => property.type === 'select')
  );
}

/** Kanban columns; dragging a card to another column changes its value. */
export function BoardView({
  schema,
  view,
  rows,
  onOpenRow,
  onSetValue,
  onAddRow,
}: Props) {
  const property = boardProperty(schema, view);
  const [over, setOver] = useState<string | null>(null);
  if (!property)
    return <p className="cms-db-hint">看板需要一個單選或狀態屬性。</p>;
  const groups = groupRows(rows as never, schema, property.name) as {
    key: string;
    rows: LayoutRow[];
  }[];
  const drop = (key: string) => (event: DragEvent) => {
    event.preventDefault();
    setOver(null);
    const row = rows.find(
      (item) => item.id === event.dataTransfer.getData('text/x-row')
    );
    if (!row) return;
    const current = row.values[property.name] ?? null;
    if ((current ?? '') === key) return;
    onSetValue(row, property.name, key || null);
  };
  return (
    <div className="cms-db-board">
      {groups.map((group) => (
        <section
          key={group.key || 'none'}
          className={`cms-db-column${over === group.key ? ' over' : ''}`}
          aria-label={`欄：${group.key || `沒有${property.name}`}`}
          onDragOver={(event) => {
            event.preventDefault();
            setOver(group.key);
          }}
          onDragLeave={() =>
            setOver((current) => (current === group.key ? null : current))
          }
          onDrop={drop(group.key)}
        >
          <h3>
            {group.key || `沒有${property.name}`}
            <small>{group.rows.length}</small>
          </h3>
          {group.rows.map((row) => (
            <article
              key={row.id}
              className="cms-db-card"
              draggable
              aria-label={`卡片：${row.title}`}
              onDragStart={(event) => {
                event.dataTransfer.setData('text/x-row', row.id);
                event.dataTransfer.effectAllowed = 'move';
              }}
            >
              <button type="button" onClick={() => onOpenRow(row)}>
                {row.icon && <span aria-hidden="true">{row.icon} </span>}
                {row.title || '未命名'}
              </button>
              <CardValues
                row={row}
                properties={cardProperties(schema, view, property.name)}
              />
            </article>
          ))}
          <button
            type="button"
            className="cms-db-new-row"
            onClick={() =>
              onAddRow(group.key ? { [property.name]: group.key } : {})
            }
          >
            <Plus size={14} aria-hidden="true" /> 新增
          </button>
        </section>
      ))}
    </div>
  );
}

/** Rows as a plain list with a few properties. */
export function ListView({ schema, view, rows, onOpenRow, onAddRow }: Props) {
  return (
    <div className="cms-db-list">
      <ul>
        {rows.map((row) => (
          <li key={row.id}>
            <button type="button" onClick={() => onOpenRow(row)}>
              {row.icon && <span aria-hidden="true">{row.icon} </span>}
              {row.title || '未命名'}
            </button>
            <span className="cms-db-list-values">
              {cardProperties(schema, view)
                .map((property) => display(row.values[property.name] ?? null))
                .filter(Boolean)
                .join(' · ')}
            </span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="cms-db-new-row"
        onClick={() => onAddRow({})}
      >
        <Plus size={14} aria-hidden="true" /> 新增
      </button>
    </div>
  );
}

/** Cards with each row's cover image. */
export function GalleryView({
  schema,
  view,
  rows,
  onOpenRow,
  onAddRow,
  coverUrl,
}: Props & { coverUrl: (row: LayoutRow) => string | null }) {
  return (
    <div className="cms-db-gallery">
      {rows.map((row) => {
        const cover = coverUrl(row);
        return (
          <article
            key={row.id}
            className="cms-db-card"
            aria-label={`卡片：${row.title}`}
          >
            <div className="cms-db-cover">
              {cover ? (
                <img src={cover} alt="" loading="lazy" />
              ) : row.icon ? (
                <span aria-hidden="true">{row.icon}</span>
              ) : null}
            </div>
            <button type="button" onClick={() => onOpenRow(row)}>
              {row.title || '未命名'}
            </button>
            <CardValues row={row} properties={cardProperties(schema, view)} />
          </article>
        );
      })}
      <button
        type="button"
        className="cms-db-gallery-add"
        onClick={() => onAddRow({})}
      >
        <Plus size={16} aria-hidden="true" /> 新增
      </button>
    </div>
  );
}

/** The property a calendar places rows by: the view's, or the first date. */
export function calendarProperty(schema: Schema, view: View) {
  return (
    schema.properties.find(
      (property) => property.name === view.date && property.type === 'date'
    ) ?? schema.properties.find((property) => property.type === 'date')
  );
}

/** A month of rows by their date; a day's + adds a row on that day. */
export function CalendarView({
  schema,
  view,
  rows,
  onOpenRow,
  onAddRow,
  onSetValue,
}: Props) {
  const property = calendarProperty(schema, view);
  const [month, setMonth] = useState(() => dayString(new Date()).slice(0, 7));
  if (!property) return <p className="cms-db-hint">日曆需要一個日期屬性。</p>;
  const byDay = new Map<string, LayoutRow[]>();
  for (const row of rows) {
    const day = row.values[property.name];
    if (typeof day === 'string')
      byDay.set(day, [...(byDay.get(day) ?? []), row]);
  }
  const undated = rows.filter(
    (row) => typeof row.values[property.name] !== 'string'
  );
  const [year, index] = month.split('-').map(Number);
  const today = dayString(new Date());
  return (
    <div className="cms-db-calendar">
      <div className="cms-db-calendar-head">
        <button
          type="button"
          aria-label="上個月"
          onClick={() => setMonth(shiftMonth(month, -1))}
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <strong>
          {year} 年 {index} 月
        </strong>
        <button
          type="button"
          aria-label="下個月"
          onClick={() => setMonth(shiftMonth(month, 1))}
        >
          <ChevronRight size={16} aria-hidden="true" />
        </button>
        <button type="button" onClick={() => setMonth(today.slice(0, 7))}>
          今天
        </button>
      </div>
      <div className="cms-db-calendar-grid">
        {['日', '一', '二', '三', '四', '五', '六'].map((day) => (
          <span key={day} className="weekday">
            {day}
          </span>
        ))}
        {monthGrid(month).map((day, cell) =>
          day ? (
            <section
              key={day}
              className={`cms-db-day${day === today ? ' today' : ''}`}
              aria-label={day}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const row = rows.find(
                  (item) => item.id === event.dataTransfer.getData('text/x-row')
                );
                if (row && row.values[property.name] !== day)
                  onSetValue(row, property.name, day);
              }}
            >
              <header>
                <span>{Number(day.slice(8))}</span>
                <button
                  type="button"
                  aria-label={`在 ${day} 新增`}
                  onClick={() => onAddRow({ [property.name]: day })}
                >
                  <Plus size={12} aria-hidden="true" />
                </button>
              </header>
              {(byDay.get(day) ?? []).map((row) => (
                <button
                  key={row.id}
                  type="button"
                  className="cms-db-event"
                  draggable
                  onDragStart={(event) =>
                    event.dataTransfer.setData('text/x-row', row.id)
                  }
                  onClick={() => onOpenRow(row)}
                >
                  {row.title || '未命名'}
                </button>
              ))}
            </section>
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: blank cells have no identity
            <span key={`blank-${cell}`} className="cms-db-day blank" />
          )
        )}
      </div>
      {undated.length > 0 && (
        <p className="cms-db-hint">
          {undated.length} 筆沒有{property.name}，可在表格或清單中設定。
        </p>
      )}
    </div>
  );
}

const DAY_MS = 86400000;
const toDate = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (day: string, count: number) => {
  const date = toDate(day);
  date.setDate(date.getDate() + count);
  return dayString(date);
};
const daysBetween = (a: string, b: string) =>
  Math.round((toDate(b).getTime() - toDate(a).getTime()) / DAY_MS);

/** Rows as bars from their start date to their end date (or one day). */
export function TimelineView({ schema, view, rows, onOpenRow }: Props) {
  const start =
    schema.properties.find((p) => p.name === view.date && p.type === 'date') ??
    schema.properties.find((p) => p.type === 'date');
  const end = schema.properties.find(
    (p) => p.name === view.end && p.type === 'date' && p.name !== start?.name
  );
  const today = dayString(new Date());
  // Six weeks from the Sunday a week before today.
  const [from, setFrom] = useState(() =>
    addDays(today, -toDate(today).getDay() - 7)
  );
  if (!start) return <p className="cms-db-hint">時間軸需要一個日期屬性。</p>;
  const days = 42;
  const dated = rows.filter(
    (row) => typeof row.values[start.name] === 'string'
  );
  const undated = rows.length - dated.length;
  return (
    <div className="cms-db-timeline">
      <div className="cms-db-calendar-head">
        <button
          type="button"
          aria-label="往前"
          onClick={() => setFrom(addDays(from, -28))}
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <strong>
          {from} – {addDays(from, days - 1)}
        </strong>
        <button
          type="button"
          aria-label="往後"
          onClick={() => setFrom(addDays(from, 28))}
        >
          <ChevronRight size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => setFrom(addDays(today, -toDate(today).getDay() - 7))}
        >
          今天
        </button>
      </div>
      <div
        className="cms-db-timeline-grid"
        style={{ ['--days' as string]: days }}
      >
        <div className="cms-db-timeline-scale" aria-hidden="true">
          {Array.from({ length: days }, (_, index) => {
            const day = addDays(from, index);
            return (
              <span key={day} className={day === today ? 'today' : ''}>
                {Number(day.slice(8)) === 1 || index === 0
                  ? `${Number(day.slice(5, 7))}/`
                  : ''}
                {Number(day.slice(8))}
              </span>
            );
          })}
        </div>
        {dated.map((row) => {
          const first = String(row.values[start.name]);
          const lastValue = end ? row.values[end.name] : null;
          const last =
            typeof lastValue === 'string' && lastValue >= first
              ? lastValue
              : first;
          const offset = daysBetween(from, first);
          const length = daysBetween(first, last) + 1;
          const left = Math.max(offset, 0);
          const right = Math.min(offset + length, days);
          return (
            <div key={row.id} className="cms-db-timeline-row">
              {right > left ? (
                <button
                  type="button"
                  className="cms-db-bar-item"
                  style={{ gridColumn: `${left + 1} / ${right + 1}` }}
                  title={`${first}${last !== first ? ` – ${last}` : ''}`}
                  onClick={() => onOpenRow(row)}
                >
                  {row.title || '未命名'}
                </button>
              ) : (
                <span
                  className="cms-db-out"
                  style={{
                    gridColumn: offset < 0 ? '1 / 2' : `${days} / ${days + 1}`,
                  }}
                >
                  {offset < 0 ? '←' : '→'} {row.title}
                </span>
              )}
            </div>
          );
        })}
      </div>
      {undated > 0 && (
        <p className="cms-db-hint">
          {undated} 筆沒有{start.name}。
        </p>
      )}
    </div>
  );
}

/** Bars per value of the grouping property: row counts or a number's sum. */
export function ChartView({ schema, view, rows }: Props) {
  const group =
    schema.properties.find((p) => p.name === view.groupBy) ??
    schema.properties.find((p) =>
      ['status', 'select', 'multi_select'].includes(p.type)
    );
  if (!group) return <p className="cms-db-hint">圖表需要一個分組屬性。</p>;
  const sum = schema.properties.find(
    (p) => p.name === view.sum && p.type === 'number'
  );
  const bars = chartBars(rows as never, schema, group.name, sum?.name);
  const max = Math.max(1, ...bars.map((bar) => bar.value));
  return (
    <figure
      className="cms-db-chart"
      aria-label={`依${group.name}${sum ? `加總${sum.name}` : '的筆數'}`}
    >
      <figcaption>
        依「{group.name}」{sum ? `加總「${sum.name}」` : '計算筆數'}
      </figcaption>
      {bars.map((bar) => (
        <div key={bar.label || 'none'} className="cms-db-chart-row">
          <span>{bar.label || `沒有${group.name}`}</span>
          <span className="cms-db-chart-track">
            <span style={{ width: `${(bar.value / max) * 100}%` }} />
          </span>
          <output>
            {Number.isInteger(bar.value) ? bar.value : bar.value.toFixed(2)}
          </output>
        </div>
      ))}
    </figure>
  );
}
