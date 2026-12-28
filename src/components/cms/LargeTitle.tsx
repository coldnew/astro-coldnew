import { useEffect, useRef, useState } from 'react';

/**
 * iPhone large title (Apple HIG): 34pt under the navigation bar; once it scrolls
 * under the bar, a 17pt copy fades in at the bar's centre. Hidden on wider screens
 * (cms-ios.css). The bar already names the screen for assistive tech.
 */
export function LargeTitle({ title }: { title: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    const bar = document.querySelector('.cms-topbar')?.getBoundingClientRect();
    const observer = new IntersectionObserver(
      ([entry]) => setCollapsed(!entry?.isIntersecting),
      { rootMargin: `-${Math.round(bar?.bottom ?? 0)}px 0px 0px 0px` }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      className="cms-large-title"
      data-collapsed={collapsed || undefined}
      aria-hidden="true"
    >
      <span className="cms-large-title-inline">{title}</span>
      {title}
    </div>
  );
}
