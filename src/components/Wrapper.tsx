import type { ReactNode } from 'react';

interface WrapperProps {
  children: ReactNode;
}

export function Wrapper({ children }: WrapperProps) {
  return (
    <div className="my-6 rounded-lg border bg-fd-card p-6">{children}</div>
  );
}
