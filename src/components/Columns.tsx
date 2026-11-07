import { Children, type ReactNode } from 'react';

/** `<Columns><Column>…</Column></Columns>`: side by side, stacked on phones. */
export function Columns({ children }: { children?: ReactNode }) {
  const count = Children.toArray(children).filter(Boolean).length || 1;
  return (
    <div
      className="note-columns"
      style={{ ['--columns' as string]: Math.min(count, 4) }}
    >
      {children}
    </div>
  );
}

export function Column({ children }: { children?: ReactNode }) {
  return <div className="note-column">{children}</div>;
}
