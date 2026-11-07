import { createYooptaMark } from '@yoopta/editor';
import type { ReactNode } from 'react';
import { markClass } from '../../lib/note-colors';

type MarkProps = { children: ReactNode; leaf: { color?: string; bg?: string } };

/** Notion text color, stored on the leaf as a color name (`leaf.color`). */
export const ColorMark = createYooptaMark<MarkProps>({
  type: 'color',
  render: ({ children, leaf }) => (
    <span className={markClass(leaf.color)}>{children}</span>
  ),
});

/** Notion background color (`leaf.bg`). */
export const BackgroundMark = createYooptaMark<MarkProps>({
  type: 'bg',
  render: ({ children, leaf }) => (
    <span className={markClass(undefined, leaf.bg)}>{children}</span>
  ),
});
