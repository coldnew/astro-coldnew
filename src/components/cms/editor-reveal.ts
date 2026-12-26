/** The visual editor's DOM, for in-page find. */
export const visualEditorRoot = () =>
  document.querySelector<HTMLElement>('.cms-editor .yoopta-editor');

/** Brings the first visible occurrence of `term` in the visual editor into view. */
export function revealInEditor(term: string, heading = false) {
  const needle = term.normalize('NFKC').toLowerCase();
  // The page may still be rendering (slower browsers, long pages).
  const started = performance.now();
  const step = () => {
    for (const block of document.querySelectorAll<HTMLElement>(
      '[data-yoopta-block-id]'
    )) {
      const text = (block.textContent ?? '').normalize('NFKC').toLowerCase();
      // A heading target is the heading itself, never a link mentioning it
      // (the previous page may still be on screen while the next loads).
      if (
        heading
          ? !block.querySelector('h1, h2, h3, h4, h5, h6') ||
            text.trim() !== needle.trim()
          : !text.includes(needle)
      )
        continue;
      block.scrollIntoView({ block: 'center' });
      block.classList.add('cms-search-hit');
      window.setTimeout(() => block.classList.remove('cms-search-hit'), 2000);
      return;
    }
    if (performance.now() - started < 3000) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

const topbarHeight = () =>
  document.querySelector?.('.cms-topbar')?.getBoundingClientRect().height ?? 0;

/**
 * Where the content is, not the raw scroll: below 600px the sticky top bar
 * gains a status row while a page opens, so a raw scroll returns one row off
 * (HIST-DRIFT). Pass this to `restoreScroll`.
 */
export const contentScroll = () => window.scrollY - topbarHeight();

/** Waits for the restored page to grow tall enough, then shows `contentScroll` again. */
export function restoreScroll(content: number) {
  let frames = 0;
  const step = () => {
    // Measured when scrolling, after the top bar has settled; 0 is the top.
    const y = content > 0 ? content + topbarHeight() : 0;
    const reachable =
      document.documentElement.scrollHeight - window.innerHeight >= y;
    if (reachable || frames++ > 30) {
      window.scrollTo(0, y);
      if (content > 0) followTopbar(content);
    } else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/**
 * The top bar can still change height just after a restore (below 600px its
 * status row goes away): keep the same content in view for a moment, until
 * the reader scrolls.
 */
function followTopbar(content: number) {
  const bar = document.querySelector?.('.cms-topbar');
  if (!bar || typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(() =>
    window.scrollTo(0, content + topbarHeight())
  );
  const stop = () => {
    observer.disconnect();
    for (const type of ['wheel', 'touchstart', 'keydown'] as const)
      window.removeEventListener(type, stop);
  };
  for (const type of ['wheel', 'touchstart', 'keydown'] as const)
    window.addEventListener(type, stop, { passive: true });
  observer.observe(bar);
  setTimeout(stop, 1500);
}
