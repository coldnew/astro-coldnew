import type { ComponentProps } from 'react';

interface CodeBlockProps extends ComponentProps<'pre'> {
  'data-language'?: string;
}

export function CodeBlock({ children, className, ...props }: CodeBlockProps) {
  return (
    <div className="relative group">
      <pre className={className} {...props}>
        {children}
      </pre>
      <button
        type="button"
        className="absolute top-3 right-2 z-10 p-1.5 rounded-lg bg-fd-background/80 backdrop-blur-lg text-fd-muted-foreground hover:text-fd-accent-foreground transition-colors"
        aria-label="Copy Text"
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
    </div>
  );
}
