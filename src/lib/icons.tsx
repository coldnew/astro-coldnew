import { icons } from 'lucide-react';
import type { ReactNode } from 'react';
import { createElement } from 'react';

/**
 * Convert icon string name to React component
 * Uses lucide-react icons
 */
export function resolveIcon(icon: string | ReactNode | undefined): ReactNode {
  if (icon === undefined) return undefined;
  if (typeof icon !== 'string') return icon;

  const Icon = icons[icon as keyof typeof icons];
  if (!Icon) {
    console.warn(`[icon-resolver] Unknown icon detected: ${icon}`);
    return undefined;
  }

  return createElement(Icon);
}
