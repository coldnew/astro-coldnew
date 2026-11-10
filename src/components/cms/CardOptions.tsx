import { Settings2 } from 'lucide-react';
import { type ReactNode, useId, useRef } from 'react';

/** One anchored popover and layout vocabulary for Twitter and GitHub cards. */
export function CardOptions({
  label,
  dialogLabel,
  alignLabel = '卡片對齊',
  widthLabel = '卡片寬度',
  align = 'left',
  width = 'compact',
  disabled,
  onChange,
  children,
}: {
  label: string;
  dialogLabel: string;
  alignLabel?: string;
  widthLabel?: string;
  align?: string;
  width?: string;
  disabled?: boolean;
  onChange: (patch: {
    align?: 'left' | 'center' | 'right';
    width?: 'compact' | 'wide' | 'full';
  }) => void;
  children?: ReactNode;
}) {
  const id = useId(),
    panel = useRef<HTMLDivElement>(null);
  return (
    <>
      <button
        type="button"
        className="cms-card-options-button cms-x-post-layout-button"
        aria-label={label}
        title={label}
        popoverTarget={id}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          if (panel.current) {
            const top = Math.max(
              12,
              Math.min(box.bottom + 6, innerHeight - 340)
            );
            panel.current.style.left = `${Math.max(12, Math.min(box.right - 230, innerWidth - 242))}px`;
            panel.current.style.top = `${top}px`;
            panel.current.style.maxHeight = `${innerHeight - top - 12}px`;
          }
        }}
      >
        <Settings2 size={14} aria-hidden="true" />
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="dialog"
        aria-label={dialogLabel}
        className="cms-card-options-panel cms-x-post-layout-panel cms-workspace-surface"
        onKeyDown={(event) => event.stopPropagation()}
      >
        <strong>卡片排版</strong>
        <span>對齊</span>
        <div
          className="cms-card-align cms-x-post-align"
          role="group"
          aria-label={alignLabel}
        >
          {(['left', 'center', 'right'] as const).map((value, i) => (
            <button
              key={value}
              type="button"
              disabled={disabled}
              aria-pressed={align === value}
              onClick={() => onChange({ align: value })}
            >
              {['靠左', '置中', '靠右'][i]}
            </button>
          ))}
        </div>
        <label>
          卡片寬度
          <select
            aria-label={widthLabel}
            disabled={disabled}
            value={width}
            onChange={(event) =>
              onChange({
                width: event.target.value as 'compact' | 'wide' | 'full',
              })
            }
          >
            <option value="compact">精簡（440px）</option>
            <option value="wide">寬版（640px）</option>
            <option value="full">填滿欄寬</option>
          </select>
        </label>
        {children}
      </div>
    </>
  );
}
