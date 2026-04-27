import type { ComponentProps } from 'react';

interface CodeBlockProps extends ComponentProps<'pre'> {
  'data-language'?: string;
}

export function CodeBlock({ children, className, ...props }: CodeBlockProps) {
  return (
    <figure
      className="my-4 rounded-xl shiki bg-fd-card relative border shadow-sm not-prose overflow-hidden text-[0.8125rem]"
      dir="ltr"
      tabIndex={-1}
    >
      <button
        type="button"
        className="absolute top-3 end-3 z-10 p-1.5 rounded-md bg-fd-muted text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground transition-colors"
        aria-label="Copy Text"
        data-fd-copy-button=""
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="lucide lucide-clipboard"
          aria-hidden="true"
        >
          <rect width="8" height="4" x="8" y="2" rx="1" ry="1"></rect>
          <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path>
        </svg>
      </button>
      <div
        role="region"
        tabIndex={0}
        className="py-3.5 overflow-auto max-h-[600px] fd-scroll-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-fd-ring"
        style={
          {
            '--padding-right': 'calc(var(--spacing) * 8)',
          } as React.CSSProperties
        }
      >
        <pre
          className={`min-w-full w-max *:flex *:flex-col ${className || ''}`}
          {...props}
        >
          {children}
        </pre>
      </div>
    </figure>
  );
}
