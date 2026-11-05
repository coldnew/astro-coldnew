import type { ReactNode } from 'react';
/** Two authored cards; responsive to the article column, including editor panes. */
export function XPostGrid({ children }: { children?: ReactNode }) {
  return (
    <div className="x-post-grid-container">
      <div className="x-post-grid">{children}</div>
    </div>
  );
}
