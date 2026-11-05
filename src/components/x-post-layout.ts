export const X_POST_ALIGNMENTS = ['left', 'center', 'right'] as const;
export const X_POST_WIDTHS = ['compact', 'wide', 'full'] as const;
export type XPostLayout = {
  align?: (typeof X_POST_ALIGNMENTS)[number];
  width?: (typeof X_POST_WIDTHS)[number];
};
