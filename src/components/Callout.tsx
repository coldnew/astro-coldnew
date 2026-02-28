import type { ReactNode } from 'react';

interface CalloutProps {
  title?: string;
  type?: 'info' | 'warn' | 'error' | 'success';
  children: ReactNode;
}

/**
 * Callout component for highlighting important information
 */
export function Callout({ title, type = 'info', children }: CalloutProps) {
  const typeStyles = {
    info: 'border-blue-500/50 bg-blue-500/10 text-blue-900 dark:text-blue-100',
    warn: 'border-yellow-500/50 bg-yellow-500/10 text-yellow-900 dark:text-yellow-100',
    error: 'border-red-500/50 bg-red-500/10 text-red-900 dark:text-red-100',
    success:
      'border-green-500/50 bg-green-500/10 text-green-900 dark:text-green-100',
  };

  return (
    <div className={`my-6 rounded-lg border-l-4 p-4 ${typeStyles[type]}`}>
      {title && <p className="mb-2 font-semibold">{title}</p>}
      <div className="text-sm">{children}</div>
    </div>
  );
}
