import { useEffect, useRef, useState } from 'react';

export type TocItem = {
  id: string;
  title: string;
  depth: number;
  url: string;
};

function TocLinks({
  items,
  active,
  onNavigate,
}: {
  items: TocItem[];
  active: string;
  onNavigate: () => void;
}) {
  const baseDepth = Math.min(...items.map((item) => item.depth));
  return (
    <ul className="docs-toc-list">
      {items.map((item) => {
        const level = item.depth - baseDepth;
        return (
          <li
            key={item.id}
            data-heading-level={item.depth}
            data-toc-level={level}
            style={{ paddingInlineStart: Math.min(level, 3) * 12 }}
          >
            <a
              href={item.url}
              className="docs-toc-link"
              aria-current={active === item.id ? 'location' : undefined}
              onClick={onNavigate}
            >
              {item.title}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

export function Toc({
  items,
  compact = false,
}: {
  items: TocItem[];
  compact?: boolean;
}) {
  const [active, setActive] = useState('');
  const container = useRef<HTMLElement | null>(null);
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const headings = items
      .map((item) => document.getElementById(item.id))
      .filter((heading): heading is HTMLElement => Boolean(heading));
    let frame = 0;
    const update = () => {
      frame = 0;
      const offset = 96;
      let current: HTMLElement | undefined = headings[0];
      for (const heading of headings) {
        if (heading.getBoundingClientRect().top <= offset) current = heading;
        else break;
      }
      if (
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 2
      )
        current = headings.at(-1);
      setActive(current?.id ?? '');
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    window.addEventListener('hashchange', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('hashchange', schedule);
    };
  }, [items]);
  useEffect(() => {
    const nav = container.current;
    if (!active || !nav || compact || !nav.getClientRects().length) return;
    const link = nav.querySelector<HTMLElement>('[aria-current="location"]');
    if (!link) return;
    const box = nav.getBoundingClientRect();
    const target = link.getBoundingClientRect();
    if (target.top < box.top + 36) nav.scrollTop += target.top - box.top - 36;
    else if (target.bottom > box.bottom - 12)
      nav.scrollTop += target.bottom - box.bottom + 12;
  }, [active, compact]);
  const navigate = () => {
    if (compact && details.current) details.current.open = false;
  };
  if (items.length === 0) return null;
  if (compact)
    return (
      <details ref={details} className="docs-toc-compact">
        <summary>本頁目錄</summary>
        <nav aria-label="文章目錄（展開）">
          <TocLinks items={items} active={active} onNavigate={navigate} />
        </nav>
      </details>
    );
  return (
    <nav
      ref={container}
      aria-label="文章目錄"
      className="docs-toc sticky top-14 max-h-[calc(100vh-3.5rem)] shrink-0 overflow-y-auto"
    >
      <p className="docs-toc-title">本頁目錄</p>
      <TocLinks items={items} active={active} onNavigate={navigate} />
    </nav>
  );
}
