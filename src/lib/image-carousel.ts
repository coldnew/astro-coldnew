export const IMAGE_CAROUSEL_VARIANTS = [
  'basic',
  'coverflow',
  'thumbnails',
  'side-by-side',
] as const;

export type ImageCarouselVariant = (typeof IMAGE_CAROUSEL_VARIANTS)[number];

export function imageCarouselVariant(
  value: unknown
): ImageCarouselVariant | null {
  if (value === undefined || value === null || value === '') return 'basic';
  return IMAGE_CAROUSEL_VARIANTS.includes(value as ImageCarouselVariant)
    ? (value as ImageCarouselVariant)
    : null;
}
