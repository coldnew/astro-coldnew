import type { CSSProperties, ReactNode } from 'react';

/** Layout only: image paths and captions remain normal authored MDX. */
export function ImageGrid({
  columns = 2,
  children,
}: {
  columns?: number | string;
  children?: ReactNode;
}) {
  const count = Number(columns);
  const safeColumns =
    Number.isInteger(count) && count >= 1 && count <= 4 ? count : 2;
  return (
    <div className="note-image-grid-shell">
      <div
        className="note-image-grid"
        style={{ '--image-columns': safeColumns } as CSSProperties}
      >
        {children}
      </div>
    </div>
  );
}
export function ImageGridItem({
  title,
  children,
}: {
  title?: string;
  children?: ReactNode;
}) {
  return (
    <div className="note-image-cell">
      {title && <div className="note-image-cell-title">{title}</div>}
      {children}
    </div>
  );
}
