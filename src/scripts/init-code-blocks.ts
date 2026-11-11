// Global initialization for code blocks across all pages

import { initCarousels } from './carousel';
import { initCopyButtons } from './copy-button';
import { initTabs } from './tabs';

async function renderMermaidElements(
  elements: NodeListOf<Element> | Element[]
) {
  const els = Array.from(elements).filter(
    (el) => !el.hasAttribute('data-mermaid-rendered')
  );
  if (els.length === 0) return;

  const mermaid = (await import('mermaid')).default;
  mermaid.initialize({ startOnLoad: false, theme: 'default' });

  for (const el of els) {
    el.setAttribute('data-mermaid-rendered', 'true');
    const chart = el.textContent?.trim() ?? '';
    if (!chart) continue;
    try {
      const id = `mermaid-${Math.random().toString(36).slice(2)}`;
      const { svg } = await mermaid.render(id, chart);
      el.innerHTML = svg;
    } catch (err) {
      console.error('[mermaid] render error', err);
    }
  }
}

function initMermaid() {
  // Render any already-present mermaid blocks
  renderMermaidElements(document.querySelectorAll('.mermaid'));

  // Watch for mermaid blocks added by React hydration
  const observer = new MutationObserver((mutations) => {
    const newEls: Element[] = [];
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches('.mermaid')) newEls.push(node);
        node.querySelectorAll('.mermaid').forEach((el) => {
          newEls.push(el);
        });
      }
    }
    if (newEls.length > 0) renderMermaidElements(newEls);
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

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

  // Image carousels
  initCarousels();

  // Initialize copy buttons
  initCopyButtons();

  // Initialize mermaid diagrams
  initMermaid();
}

// Run on initial page load
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initCodeBlocks);
} else {
  initCodeBlocks();
}

// Run on Astro page transitions
document.addEventListener('astro:page-load', initCodeBlocks);
