import { FileText, LayoutTemplate } from 'lucide-react';
import type { KeyboardEvent } from 'react';

type Template = { id: string; title: string; icon?: string };

/**
 * New page from a template, next to + in the sidebar: lists the templates
 * this workspace offers. Hidden when there are none.
 */
export function TemplateMenu({
  templates,
  disabled,
  onPick,
}: {
  templates: Template[];
  disabled: boolean;
  onPick: (id: string) => void;
}) {
  if (!templates.length) return null;
  const close = (element: HTMLElement) =>
    element.closest('details')?.removeAttribute('open');
  return (
    <details
      className="cms-template-menu"
      onKeyDown={(event: KeyboardEvent<HTMLDetailsElement>) => {
        if (event.key !== 'Escape') return;
        event.currentTarget.open = false;
        event.currentTarget.querySelector('summary')?.focus();
      }}
    >
      <summary aria-label="從範本新增" title="從範本新增">
        <LayoutTemplate size={14} aria-hidden="true" />
      </summary>
      <div className="cms-template-menu-panel" role="menu" aria-label="範本">
        {templates.map((template) => (
          <button
            key={template.id}
            type="button"
            role="menuitem"
            disabled={disabled}
            onClick={(event) => {
              close(event.currentTarget);
              onPick(template.id);
            }}
          >
            {template.icon ? (
              <span aria-hidden="true">{template.icon}</span>
            ) : (
              <FileText size={14} aria-hidden="true" />
            )}
            {template.title || '未命名範本'}
          </button>
        ))}
      </div>
    </details>
  );
}
