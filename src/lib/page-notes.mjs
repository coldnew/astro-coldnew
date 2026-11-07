/** Only explicitly opted-in annotation text may leave the notebook. */
export function publicAnnotations(value) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) =>
    entry &&
    typeof entry === 'object' &&
    entry.export === true &&
    typeof entry.id === 'string' &&
    entry.id.trim() &&
    typeof entry.text === 'string' &&
    entry.text.trim()
      ? [{ id: entry.id, text: entry.text.trim() }]
      : []
  );
}
