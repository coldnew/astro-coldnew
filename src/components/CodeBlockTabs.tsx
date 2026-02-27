import type { ComponentProps, ReactNode } from 'react';

interface CodeBlockTabsProps {
  defaultValue: string;
  children: ReactNode;
}

interface CodeBlockTabsListProps {
  children: ReactNode;
}

interface CodeBlockTabsTriggerProps {
  value: string;
  children: ReactNode;
}

interface CodeBlockTabProps {
  value: string;
  children: ReactNode;
}

export function CodeBlockTabs({ defaultValue, children }: CodeBlockTabsProps) {
  return (
    <div
      dir="ltr"
      data-orientation="horizontal"
      data-default-value={defaultValue}
      className="bg-fd-card rounded-xl border my-4"
    >
      {children}
    </div>
  );
}

export function CodeBlockTabsList({ children }: CodeBlockTabsListProps) {
  return (
    <div
      role="tablist"
      aria-orientation="horizontal"
      className="flex flex-row px-2 overflow-x-auto text-fd-muted-foreground"
      tabIndex={0}
    >
      {children}
    </div>
  );
}

export function CodeBlockTabsTrigger({
  value,
  children,
}: CodeBlockTabsTriggerProps) {
  return (
    <button
      type="button"
      role="tab"
      data-value={value}
      className="relative group inline-flex text-sm font-medium text-nowrap items-center transition-colors gap-2 px-2 py-1.5 hover:text-fd-accent-foreground data-[state=active]:text-fd-primary [&_svg]:size-3.5"
      tabIndex={-1}
      data-orientation="horizontal"
    >
      <div className="absolute inset-x-2 bottom-0 h-px group-data-[state=active]:bg-fd-primary" />
      {children}
    </button>
  );
}

export function CodeBlockTab({ value, children }: CodeBlockTabProps) {
  return (
    <div
      role="tabpanel"
      data-value={value}
      data-orientation="horizontal"
      tabIndex={0}
      className="focus-visible:outline-none"
    >
      {children}
    </div>
  );
}
