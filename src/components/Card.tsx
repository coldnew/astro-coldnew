import type { HTMLAttributes, ReactNode } from 'react';

export interface CardsProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
}

export function Cards({ className = '', children, ...props }: CardsProps) {
  return (
    <div
      {...props}
      className={`grid grid-cols-2 gap-3 @container ${className}`}
    >
      {children}
    </div>
  );
}

export interface CardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  href?: string;
  external?: boolean;
}

export function Card({
  icon,
  title,
  description,
  href,
  external,
  className = '',
  children,
  ...props
}: CardProps) {
  const baseClasses =
    'block rounded-xl border bg-fd-card p-4 text-fd-card-foreground transition-colors @max-lg:col-span-full';
  const hoverClasses = href ? 'hover:bg-fd-accent/80' : '';
  const combinedClasses = `${baseClasses} ${hoverClasses} ${className}`;

  const content = (
    <>
      {icon && (
        <div className="not-prose mb-2 w-fit shadow-md rounded-lg border bg-fd-muted p-1.5 text-fd-muted-foreground [&_svg]:size-4">
          {icon}
        </div>
      )}
      <h3 className="not-prose mb-1 text-sm font-medium">{title}</h3>
      {description && (
        <p className="my-0! text-sm text-fd-muted-foreground">{description}</p>
      )}
      {children && (
        <div className="text-sm text-fd-muted-foreground prose-no-margin empty:hidden">
          {children}
        </div>
      )}
    </>
  );

  if (href) {
    return (
      <a
        {...props}
        href={href}
        data-card
        className={combinedClasses}
        target={external ? '_blank' : undefined}
        rel={external ? 'noopener noreferrer' : undefined}
      >
        {content}
      </a>
    );
  }

  return (
    <div {...props} data-card className={combinedClasses}>
      {content}
    </div>
  );
}
