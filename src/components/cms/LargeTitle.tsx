import { useEffect, useRef, useState } from 'react';

/**
 * WebKit rejects a rootMargin that is not px or %, including `--12px` from a
 * negative bar edge and `-NaNpx`. Either throw unmounts the notes root.
 */
export function largeTitleRootMargin(bottom: number | undefined) {
  const inset =
    typeof bottom === 'number' && Number.isFinite(bottom)
      ? Math.max(0, Math.round(bottom))
      : 0;
  return `-${inset}px 0px 0px 0px`;
}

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
    let observer: IntersectionObserver | undefined;
    try {
      observer = new IntersectionObserver(
        ([entry]) => setCollapsed(!entry?.isIntersecting),
        { rootMargin: largeTitleRootMargin(bar?.bottom) }
      );
      observer.observe(element);
    } catch {
      return;
    }
    return () => observer?.disconnect();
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
