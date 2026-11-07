import type { ReactNode } from 'react';
import { markClass } from '../lib/note-colors';

/** `<Mark color="red" bg="yellow">…</Mark>`: Notion text and background colors. */
export function Mark({
  color,
  bg,
  children,
}: {
  color?: string;
  bg?: string;
  children?: ReactNode;
}) {
  return <span className={markClass(color, bg) || undefined}>{children}</span>;
}
