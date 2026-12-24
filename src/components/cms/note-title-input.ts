/**
 * A note title is one line. Return in the title box moves to the body (as in
 * Apple Notes); line breaks that arrive any other way, such as a paste,
 * become spaces.
 */
export function nextTitle(
  previous: string,
  value: string
): { title: string; toBody: boolean } {
  if (!/[\r\n]/.test(value)) return { title: value, toBody: false };
  const withoutBreak = value.replace(/\r?\n|\r/, '');
  if (withoutBreak === previous && value.length - previous.length <= 2)
    return { title: previous, toBody: true };
  return {
    title: value.replace(/\s*(?:\r\n|\r|\n)+\s*/g, ' ').trim(),
    toBody: false,
  };
}
