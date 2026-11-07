/** Notion's text and background colors, by name. MDX stores only the name. */
export const NOTE_COLORS = [
  'gray',
  'brown',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'pink',
  'red',
] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];
export const NOTE_COLOR_LABELS: Record<NoteColor, string> = {
  gray: '灰色',
  brown: '棕色',
  orange: '橘色',
  yellow: '黃色',
  green: '綠色',
  blue: '藍色',
  purple: '紫色',
  pink: '粉紅色',
  red: '紅色',
};
export const isNoteColor = (value: unknown): value is NoteColor =>
  typeof value === 'string' &&
  (NOTE_COLORS as readonly string[]).includes(value);

/** Class names shared by the editor marks and the Blog `<Mark>` component. */
export const markClass = (color?: unknown, bg?: unknown) =>
  [
    isNoteColor(color) ? `note-color-${color}` : '',
    isNoteColor(bg) ? `note-bg-${bg}` : '',
  ]
    .filter(Boolean)
    .join(' ');
