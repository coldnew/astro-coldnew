import type { HTMLAttributes } from 'react';

/** Shared reading surface for saved external content, independent of its provider. */
export function ExternalCard({
  className = '',
  align = 'left',
  width = 'compact',
  ...props
}: HTMLAttributes<HTMLElement> & { align?: string; width?: string }) {
  return (
    <article
      {...props}
      className={`external-card ${className}`}
      data-align={['left', 'center', 'right'].includes(align) ? align : 'left'}
      data-width={
        ['compact', 'wide', 'full'].includes(width) ? width : 'compact'
      }
    />
  );
}
export function ExternalCardHeader({
  className = '',
  ...props
}: HTMLAttributes<HTMLElement>) {
  return <header {...props} className={`external-card-header ${className}`} />;
}
export function ExternalCardBody({
  className = '',
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={`external-card-body ${className}`} />;
}
export function ExternalCardFooter({
  className = '',
  ...props
}: HTMLAttributes<HTMLElement>) {
  return <footer {...props} className={`external-card-footer ${className}`} />;
}
