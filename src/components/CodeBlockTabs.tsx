import { createContext, type ReactNode, useContext, useState } from 'react';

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

type TabsContextType = {
  activeValue: string;
  setActiveValue: (value: string) => void;
};

const TabsContext = createContext<TabsContextType | null>(null);

export function CodeBlockTabs({ defaultValue, children }: CodeBlockTabsProps) {
  const [activeValue, setActiveValue] = useState(defaultValue);
  return (
    <TabsContext.Provider value={{ activeValue, setActiveValue }}>
      <div
        dir="ltr"
        data-orientation="horizontal"
        data-default-value={defaultValue}
        className="cms-code-tabs bg-fd-card rounded-xl border shadow-sm my-4"
      >
        {children}
      </div>
    </TabsContext.Provider>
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
  const context = useContext(TabsContext);
  const isActive = context ? context.activeValue === value : undefined;
  return (
    <button
      type="button"
      role="tab"
      data-value={value}
      aria-selected={isActive}
      data-state={
        isActive === undefined ? undefined : isActive ? 'active' : 'inactive'
      }
      onClick={() => context?.setActiveValue(value)}
      className={`cms-code-tab relative group inline-flex text-sm font-medium text-nowrap items-center transition-colors gap-2 px-2 py-1.5 hover:text-fd-accent-foreground data-[state=active]:text-fd-primary [&_svg]:size-3.5 ${isActive ? 'active' : ''}`}
      tabIndex={isActive ? 0 : -1}
      data-orientation="horizontal"
    >
      <div className="absolute inset-x-2 bottom-0 h-px group-data-[state=active]:bg-fd-primary" />
      {children}
    </button>
  );
}

export function CodeBlockTab({ value, children }: CodeBlockTabProps) {
  const context = useContext(TabsContext);
  const isHidden = context ? context.activeValue !== value : undefined;
  return (
    <div
      role="tabpanel"
      data-value={value}
      data-orientation="horizontal"
      data-state={
        isHidden === undefined ? undefined : isHidden ? 'inactive' : 'active'
      }
      hidden={isHidden}
      className="focus-visible:outline-none"
    >
      {children}
    </div>
  );
}
