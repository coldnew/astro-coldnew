import type { ComponentProps, ReactNode } from 'react';

interface CodeBlockProps extends ComponentProps<'pre'> {
  title?: string;
  icon?: ReactNode;
  allowCopy?: boolean;
  keepBackground?: boolean;
  inTab?: boolean;
  'data-line-numbers'?: boolean;
  'data-line-numbers-start'?: number;
}

export function CodeBlock({
  title,
  icon,
  allowCopy = true,
  keepBackground = false,
  inTab = false,
  children,
  className,
  style,
  'data-line-numbers': lineNumbers,
  'data-line-numbers-start': lineNumbersStart,
  ...preProps
}: CodeBlockProps) {
  const viewportStyle: React.CSSProperties = {
    ...(!title
      ? ({
          '--padding-right': 'calc(var(--spacing) * 8)',
        } as React.CSSProperties)
      : {}),
    ...(lineNumbers
      ? { counterSet: `line ${Number(lineNumbersStart ?? 1) - 1}` }
      : {}),
  };

  return (
    <figure
      dir="ltr"
      tabIndex={-1}
      className={[
        inTab
          ? 'bg-fd-secondary -mx-px -mb-px last:rounded-b-xl'
          : 'my-4 bg-fd-card rounded-xl',
        keepBackground && 'bg-(--shiki-light-bg) dark:bg-(--shiki-dark-bg)',
        'shiki relative overflow-hidden border border-fd-border text-sm shadow-sm not-prose',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {title ? (
        <div className="flex h-9.5 items-center gap-2 border-b border-fd-border px-4 text-fd-muted-foreground">
          {typeof icon === 'string' ? (
            <div
              className="[&_svg]:size-3.5"
              // biome-ignore lint/security/noDangerouslySetInnerHtml: icon html from trusted source
              dangerouslySetInnerHTML={{ __html: icon }}
            />
          ) : (
            icon
          )}
          <figcaption className="flex-1 truncate">{title}</figcaption>
          {allowCopy && (
            <div className="-me-2">
              <CopyButton />
            </div>
          )}
        </div>
      ) : (
        allowCopy && (
          <div className="absolute right-2 top-3 z-2 rounded-lg text-fd-muted-foreground backdrop-blur-lg">
            <CopyButton />
          </div>
        )
      )}
      <div
        role="region"
        tabIndex={0}
        className="text-[0.8125rem] py-3.5 overflow-auto max-h-[600px] fd-scroll-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-fd-ring"
        style={viewportStyle}
      >
        <pre
          className={`min-w-full w-max *:flex *:flex-col ${className || ''}`}
          style={style}
          {...preProps}
        >
          {children}
        </pre>
      </div>
    </figure>
  );
}

function CopyButton() {
  return (
    <button
      type="button"
      className="inline-flex items-center justify-center rounded-md p-1 text-sm font-medium transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-fd-ring size-6"
      aria-label="Copy Text"
      data-fd-copy-button=""
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="lucide lucide-clipboard"
        aria-hidden="true"
      >
        <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
        <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      </svg>
    </button>
  );
}
