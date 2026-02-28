import type { ReactNode } from 'react';

interface AutoTypeTableProps {
  cwd?: boolean;
  path: string;
  name: string;
  children?: ReactNode;
}

/**
 * Auto Type Table component stub
 * In a real implementation, this would use fumadocs-typescript to generate
 * type tables from TypeScript files
 */
export function AutoTypeTable({ path, name }: AutoTypeTableProps) {
  return (
    <div className="my-6 rounded-lg border bg-fd-secondary/50 p-4">
      <p className="text-sm text-fd-muted-foreground">
        Type table for <code className="text-fd-primary">{name}</code> from{' '}
        <code>{path}</code>
      </p>
      <p className="mt-2 text-xs text-fd-muted-foreground">
        (Type table generation requires fumadocs-typescript package)
      </p>
    </div>
  );
}
