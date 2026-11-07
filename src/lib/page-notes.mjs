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

/** Non-security fingerprint for freshness hints; revision remains the write guard. */
export function summaryFingerprint(value) {
  let a = 2166136261,
    b = 3339675911;
  for (const character of String(value)) {
    const code = character.codePointAt(0);
    a = Math.imul(a ^ code, 16777619);
    b = Math.imul(b ^ code, 2246822519);
  }
  return `v1:${String(value).length}:${(a >>> 0).toString(16)}:${(b >>> 0).toString(16)}`;
}
export function summaryProvenance(markdown, summary, kind = 'reviewed') {
  return {
    body: summaryFingerprint(markdown),
    summary: summaryFingerprint(summary),
    kind,
    reviewedAt: new Date().toISOString(),
  };
}
export function summaryFreshness(markdown, summary, source) {
  if (!summary.trim()) return 'empty';
  if (
    !source ||
    typeof source !== 'object' ||
    typeof source.body !== 'string' ||
    source.summary !== summaryFingerprint(summary)
  )
    return 'unknown';
  return source.body === summaryFingerprint(markdown) ? 'current' : 'stale';
}
