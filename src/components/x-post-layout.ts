export const X_POST_ALIGNMENTS = ['left', 'center', 'right'] as const;
export const X_POST_WIDTHS = ['compact', 'wide', 'full'] as const;
export type XPostLayout = {
  align?: (typeof X_POST_ALIGNMENTS)[number];
  width?: (typeof X_POST_WIDTHS)[number];
};

/** Mixed photo/video posts need room for two readable media panels. */
export const xPostWidth = (width: XPostLayout['width'], mixedMedia: boolean) =>
  width ?? (mixedMedia ? 'full' : 'compact');
