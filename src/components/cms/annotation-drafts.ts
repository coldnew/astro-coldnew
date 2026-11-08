type Draft = {
  id: string;
  text: string;
  target: unknown;
  base?: string;
  attempted?: boolean;
  submittedRecord?: string;
};

export const annotationRecordKey = (value: unknown): string | undefined =>
  JSON.stringify(value, (_, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((key) => [key, item[key]])
        )
      : item
  );

/** A disk record acknowledges this exact submitted edit, never merely itself. */
export function annotationDraftSaved(draft: Draft, saved: unknown[]) {
  // Earlier composer journals stored the submitted record in base.
  const expected =
    draft.submittedRecord ?? (draft.attempted ? draft.base : undefined);
  if (!expected) return false;
  try {
    const record = JSON.parse(expected);
    if (
      record.id !== draft.id ||
      record.text !== draft.text.trim() ||
      annotationRecordKey(record.target ?? { type: 'page' }) !==
        annotationRecordKey(draft.target)
    )
      return false;
    return saved.some((value) => annotationRecordKey(value) === expected);
  } catch {
    return false;
  }
}

/** Retry against either the original disk base or our own queued edit. */
export function annotationDraftCanApply(draft: Draft, current: unknown) {
  if (current === undefined) return !draft.base;
  const key = annotationRecordKey(current);
  return Boolean(key && (key === draft.base || key === draft.submittedRecord));
}
