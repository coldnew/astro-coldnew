function readTabValue(element: Element) {
  return (
    element.getAttribute('data-value') ??
    element.getAttribute('data-tab-trigger') ??
    element.getAttribute('data-tab-content')
  );
}

// Initialize custom CodeBlockTabs and MDX Tabs components
export function initTabs() {
  document.querySelectorAll('[role="tablist"]').forEach((tablist) => {
    const container = tablist.closest('[data-default-value]') as HTMLElement;
    if (!container) return;

    const defaultValue = container.getAttribute('data-default-value');
    const tabs = tablist.querySelectorAll('[role="tab"]');
    const panels = container.querySelectorAll('[role="tabpanel"]');

    // Initialize default tab
    tabs.forEach((tab) => {
      const value = readTabValue(tab);
      const isDefault = value === defaultValue;
      tab.setAttribute('aria-selected', isDefault.toString());
      tab.setAttribute('data-state', isDefault ? 'active' : 'inactive');
      tab.setAttribute('tabindex', isDefault ? '0' : '-1');
    });

    // Initialize panels
    panels.forEach((panel) => {
      const value = readTabValue(panel);
      const isDefault = value === defaultValue;
      panel.setAttribute('data-state', isDefault ? 'active' : 'inactive');
      (panel as HTMLElement).hidden = !isDefault;
    });

    // Add click handlers
    tabs.forEach((tab) => {
      tab.addEventListener('click', (e) => {
        e.preventDefault();
        const clickedTab = e.currentTarget as HTMLElement;
        const value = readTabValue(clickedTab);

        if (!value) return;

        // Update tabs
        tabs.forEach((t) => {
          const isActive = t === clickedTab;
          t.setAttribute('aria-selected', isActive.toString());
          t.setAttribute('data-state', isActive ? 'active' : 'inactive');
          t.setAttribute('tabindex', isActive ? '0' : '-1');
          if (isActive) t.classList.add('active');
          else t.classList.remove('active');
        });

        // Update panels
        panels.forEach((panel) => {
          const panelValue = readTabValue(panel);
          const isActive = panelValue === value;
          panel.setAttribute('data-state', isActive ? 'active' : 'inactive');
          (panel as HTMLElement).hidden = !isActive;
        });
      });
    });
  });
}
