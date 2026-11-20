import { ChevronDown, Plus, Settings } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import {
  BLANK_ROW,
  type DatabaseRowTemplate,
  type Value,
} from '../../lib/database-model';

export type DatabaseSplitAddProps = {
  templates?: DatabaseRowTemplate[];
  defaultValues?: Record<string, Value>;
  variant?: 'primary' | 'subtle';
  onAddRow: (values?: Record<string, Value>, templateId?: string) => void;
  onManageTemplates?: () => void;
};

/** The focusable items of an open menu, in order. */
const menuItems = (menu: HTMLElement | null) =>
  Array.from(menu?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

/** The template the plain "新增" uses: the marked default, else the first. */
export const defaultTemplateOf = (templates: DatabaseRowTemplate[]) =>
  templates.find((t) => t.isDefault) ?? templates[0] ?? null;

/**
 * Notion's `[ + 新增 ▾ ]`: the main part adds a row with the default
 * template; the arrow opens a menu of templates, a blank row and "管理範本…".
 * The menu follows the WAI-ARIA menu button pattern: focus moves into it,
 * arrows/Home/End move between items, Escape returns to the arrow.
 */
export function DatabaseSplitAdd({
  templates = [],
  defaultValues,
  variant = 'primary',
  onAddRow,
  onManageTemplates,
}: DatabaseSplitAddProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  /** Which item gets focus when the menu opens: first or last. */
  const focusOnOpen = useRef<'first' | 'last'>('first');

  const defaultTemplate = defaultTemplateOf(templates);
  const label = defaultTemplate
    ? `新增（套用範本：${defaultTemplate.name}）`
    : '新增資料列';

  const close = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) toggleRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const list = menuItems(menuRef.current);
    (focusOnOpen.current === 'last' ? list.at(-1) : list[0])?.focus();
    const handlePointer = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handlePointer);
    return () => document.removeEventListener('mousedown', handlePointer);
  }, [open]);

  const openWith = (focus: 'first' | 'last') => {
    focusOnOpen.current = focus;
    setOpen(true);
  };

  const handleToggleKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      openWith(event.key === 'ArrowUp' ? 'last' : 'first');
    }
  };

  const handleMenuKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const list = menuItems(menuRef.current);
    const index = list.indexOf(document.activeElement as HTMLElement);
    const move = (next: number) => {
      event.preventDefault();
      list[(next + list.length) % list.length]?.focus();
    };
    if (event.key === 'ArrowDown') move(index + 1);
    else if (event.key === 'ArrowUp') move(index - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(list.length - 1);
    else if (event.key === 'Escape') {
      event.preventDefault();
      // Keep an enclosing dialog or page handler from also reacting.
      event.stopPropagation();
      close(true);
    } else if (event.key === 'Tab') setOpen(false);
  };

  const choose = (templateId?: string) => {
    close(true);
    onAddRow(defaultValues, templateId);
  };

  return (
    <div
      ref={containerRef}
      className={`cms-db-split-add${variant === 'subtle' ? ' subtle' : ''}`}
    >
      <button
        type="button"
        className="cms-db-add-primary"
        onClick={() => {
          setOpen(false);
          onAddRow(defaultValues, defaultTemplate?.id);
        }}
        title={label}
        // A table shows this both in the toolbar and under its rows; the
        // toolbar's fuller name keeps the two apart for screen readers.
        aria-label={variant === 'primary' ? label : undefined}
      >
        <Plus size={14} aria-hidden="true" />
        <span>新增</span>
      </button>

      <button
        ref={toggleRef}
        type="button"
        className="cms-db-add-toggle"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="選擇新列範本"
        onClick={() => (open ? setOpen(false) : openWith('first'))}
        onKeyDown={handleToggleKey}
      >
        <ChevronDown size={14} aria-hidden="true" />
      </button>

      {open && (
        <div
          ref={menuRef}
          className="cms-db-template-menu"
          role="menu"
          aria-label="資料庫列範本"
          onKeyDown={handleMenuKey}
        >
          <div className="cms-db-template-section-title" aria-hidden="true">
            範本
          </div>
          {templates.length > 0 ? (
            templates.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className="cms-db-template-item"
                onClick={() => choose(tpl.id)}
              >
                <span className="cms-db-template-icon" aria-hidden="true">
                  {tpl.icon || '📄'}
                </span>
                <span className="cms-db-template-name">{tpl.name}</span>
                {tpl.isDefault && (
                  <span className="cms-db-template-badge">預設</span>
                )}
              </button>
            ))
          ) : (
            <div className="cms-db-template-empty">尚無自訂範本</div>
          )}

          <hr className="cms-db-menu-divider" />

          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className="cms-db-template-item"
            onClick={() => choose(BLANK_ROW)}
          >
            <span className="cms-db-template-icon" aria-hidden="true">
              📝
            </span>
            <span className="cms-db-template-name">空白資料列</span>
          </button>

          {onManageTemplates && (
            <>
              <hr className="cms-db-menu-divider" />
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                className="cms-db-template-item cms-db-template-manage"
                onClick={() => {
                  setOpen(false);
                  onManageTemplates();
                }}
              >
                <Settings size={14} aria-hidden="true" />
                <span>管理範本…</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
