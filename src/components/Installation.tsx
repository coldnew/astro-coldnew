import type { ReactNode } from 'react';

interface InstallationProps {
  name: string;
  children?: ReactNode;
}

/**
 * Installation component for fumadocs components
 * Shows installation instructions using Fumadocs CLI
 */
export function Installation({ name }: InstallationProps) {
  return (
    <div className="my-6 rounded-xl border bg-fd-card p-4 text-fd-card-foreground">
      <div className="mb-3">
        <p className="font-medium">Install to your codebase</p>
        <p className="mt-1 text-sm text-fd-muted-foreground">
          Easier customisation & control.
        </p>
      </div>
      <div className="rounded-lg bg-fd-secondary p-3">
        <code className="text-sm">npx @fumadocs/cli@latest add {name}</code>
      </div>
    </div>
  );
}
