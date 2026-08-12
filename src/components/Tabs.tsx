import { Children, isValidElement, type ReactNode } from 'react';
import { cn } from '../lib/utils';

interface TabsProps {
  items?: string[];
  defaultValue?: string;
  defaultIndex?: number;
  children: ReactNode;
}

interface TabProps {
  value?: string;
  children: ReactNode;
}

interface TabsListProps {
  children: ReactNode;
}

interface TabsTriggerProps {
  value: string;
  children: ReactNode;
}

interface TabsContentProps {
  value: string;
  children: ReactNode;
}

function getTabValue(child: ReactNode, fallback: string) {
  if (
    isValidElement<TabProps>(child) &&
    typeof child.props.value === 'string'
  ) {
    return child.props.value;
  }
  return fallback;
}

export function Tabs({
  items,
  defaultValue,
  defaultIndex = 0,
  children,
}: TabsProps) {
  const childArray = Children.toArray(children);
  const values =
    items ??
    childArray.map((child, index) => getTabValue(child, `tab-${index + 1}`));
  const activeValue = defaultValue ?? values[defaultIndex] ?? values[0];
  const hasManualList = childArray.some(
    (child) => isValidElement(child) && child.type === TabsList
  );

  return (
    <div
      data-tabs
      data-default-value={activeValue}
      className="my-6 rounded-lg border border-fd-border bg-fd-card shadow-sm"
    >
      {!hasManualList && values.length > 0 && (
        <TabsList>
          {values.map((value) => (
            <TabsTrigger key={value} value={value}>
              {value}
            </TabsTrigger>
          ))}
        </TabsList>
      )}
      <div className={cn(hasManualList ? '' : 'border-t border-fd-border')}>
        {childArray.map((child, index) => {
          if (isValidElement(child) && child.type === TabsList) {
            return child;
          }
          const value = getTabValue(child, values[index] ?? `tab-${index + 1}`);
          return (
            <TabsContent key={value} value={value}>
              {child}
            </TabsContent>
          );
        })}
      </div>
    </div>
  );
}

export function Tab({ children }: TabProps) {
  return <>{children}</>;
}

export function TabsList({ children }: TabsListProps) {
  return (
    <div
      role="tablist"
      aria-orientation="horizontal"
      className="flex gap-1 overflow-x-auto border-b border-fd-border px-2 py-2"
    >
      {children}
    </div>
  );
}

export function TabsTrigger({ value, children }: TabsTriggerProps) {
  return (
    <button
      type="button"
      role="tab"
      data-tab-trigger={value}
      className="rounded-md px-3 py-1.5 text-sm font-medium text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground data-[state=active]:bg-fd-background data-[state=active]:text-fd-foreground data-[state=active]:shadow-sm"
    >
      {children}
    </button>
  );
}

export function TabsContent({ value, children }: TabsContentProps) {
  return (
    <div
      role="tabpanel"
      data-tab-content={value}
      className="p-4 data-[state=inactive]:hidden"
    >
      {children}
    </div>
  );
}
