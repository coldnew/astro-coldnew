import type { ReactNode } from 'react';
import { CalloutIcon } from './CalloutIcon';

interface CalloutProps {
  title?: string;
  alert?: string;
  type?: 'info' | 'warn' | 'error' | 'success';
  children: ReactNode;
}

/**
 * Callout component for highlighting important information
 */
export function Callout({
  title,
  type = 'info',
  alert,
  children,
}: CalloutProps) {
  return (
    <aside className={`note-callout note-callout-${type}`}>
      <span className="note-callout-icon">
        <CalloutIcon type={type} alert={alert} />
      </span>
      <div className="note-callout-content">
        {title && <p className="note-callout-title">{title}</p>}
        <div className="note-callout-body">{children}</div>
      </div>
    </aside>
  );
}
