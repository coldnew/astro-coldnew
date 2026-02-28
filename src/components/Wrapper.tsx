import type { ReactNode } from 'react';

interface WrapperProps {
  children: ReactNode;
}

/**
 * Wrapper component for fumadocs examples
 * Provides a container for demo content
 */
export function Wrapper({ children }: WrapperProps) {
  return (
    <div className="my-6 rounded-lg border bg-fd-card p-6">{children}</div>
  );
}
