'use client';

import { Tab, Tabs } from 'fumadocs-ui/components/tabs';
import { useEffect, useState } from 'react';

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

export function UrlBar() {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const timer = setInterval(() => {
      setUrl(window.location.pathname + window.location.hash);
    }, 100);

    return () => {
      clearInterval(timer);
    };
  }, []);

  return <pre className="rounded-lg border bg-card p-2 text-sm">{url}</pre>;
}

export function WithoutValueTest() {
  const [items, setItems] = useState(['Item 1', 'Item 2']);

  return (
    <>
      <Tabs items={items}>
        {items.map((item) => (
          <Tab key={item}>{item}</Tab>
        ))}
      </Tabs>
      <button
        type="button"
        className={cn(
          buttonVariants({
            variant: 'secondary',
          })
        )}
        onClick={() => setItems(['Item 1', 'Item 3', 'Item 2'])}
      >
        Change Items
      </button>
    </>
  );
}
