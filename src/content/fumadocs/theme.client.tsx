'use client';
import { type ReactElement, useState } from 'react';

// Simple cn utility
const cn = (...classes: (string | undefined | false)[]) =>
  classes.filter(Boolean).join(' ');

// Simple button variants
const buttonVariants = ({ variant }: { variant?: string }) => {
  const base =
    'inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors';
  if (variant === 'secondary')
    return `${base} bg-secondary text-secondary-foreground hover:bg-secondary/80`;
  return base;
};

export function WidthTrigger(): ReactElement {
  const [enabled, setEnabled] = useState(false);

  return (
    <button
      type="button"
      className={cn(buttonVariants({ variant: 'secondary' }))}
      onClick={() => {
        setEnabled((prev) => !prev);
      }}
    >
      {enabled ? <style>{`:root { --fd-layout-width: 1400px; }`}</style> : null}
      Trigger Width:
      <span className="ms-1.5 text-fd-muted-foreground">
        {enabled ? '1400px' : 'default'}
      </span>
    </button>
  );
}
