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

/** Waits for the restored page to grow tall enough before scrolling. */
export function restoreScroll(y: number) {
  let frames = 0;
  const step = () => {
    const reachable =
      document.documentElement.scrollHeight - window.innerHeight >= y;
    if (reachable || frames++ > 30) window.scrollTo(0, y);
    else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
