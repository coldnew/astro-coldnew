import type { HTMLAttributes, ReactNode } from 'react';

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
  avatarClassName = '',
  name,
  subtitle,
  avatarAlt = name,
  avatar,
  profileUrl,
  profileLabel,
  identityUrl = profileUrl,
  sourceUrl,
  sourceLabel,
  mark,
  controls,
}: {
  className?: string;
  avatarClassName?: string;
  name: string;
  subtitle: string;
  avatarAlt?: string;
  avatar?: string;
  profileUrl?: string;
  profileLabel: string;
  identityUrl?: string;
  sourceUrl?: string;
  sourceLabel: string;
  mark: ReactNode;
  controls?: ReactNode;
}) {
  const avatarClass = `external-card-avatar ${avatarClassName}`;
  return (
    <header className={`external-card-header ${className}`}>
      <a
        className="external-card-avatar-link"
        href={profileUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={profileLabel}
      >
        {avatar ? (
          <img
            className={avatarClass}
            src={avatar}
            alt={`${avatarAlt} 頭像`}
            width={24}
            height={24}
            loading="lazy"
            decoding="async"
          />
        ) : (
          <span className={avatarClass} aria-hidden="true">
            {Array.from(avatarAlt)[0]}
          </span>
        )}
      </a>
      <a
        className="external-card-identity"
        href={identityUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        <strong>{name}</strong>
        <span>{subtitle}</span>
      </a>
      {controls}
      <a
        className="external-card-mark"
        href={sourceUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={sourceLabel}
      >
        {mark}
      </a>
    </header>
  );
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
