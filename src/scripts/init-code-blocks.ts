// Global initialization for code blocks across all pages

import { initCopyButtons } from './copy-button';
import { initTabs } from './tabs';

function initCodeBlocks() {
  // Fix shiki class names
  document.querySelectorAll('.shiki').forEach((el) => {
    const classes = el.className.split(' ');
    const idx = classes.indexOf('shiki-themes');
    if (idx !== -1) {
      classes.splice(idx, 0, 'shiki');
    } else {
      classes.push('shiki', 'shiki-themes', 'github-light', 'github-dark');
    }
    el.className = classes.join(' ');
  });

  // Initialize custom tabs
  initTabs();

  // Initialize copy buttons
  initCopyButtons();
}

// Run on initial page load
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initCodeBlocks);
} else {
  initCodeBlocks();
}

// Run on Astro page transitions
document.addEventListener('astro:page-load', initCodeBlocks);
