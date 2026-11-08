import { describe, expect, it } from 'vitest';
import {
  annotationDraftCanApply,
  annotationDraftSaved,
  annotationRecordKey,
} from './annotation-drafts';

describe('annotation draft acknowledgement and retry', () => {
  const original = {
    id: 'a',
    text: 'Old thought',
    target: { type: 'page' },
    extra: 'keep',
  };
  const submitted = {
    ...original,
    text: 'New thought',
    updatedAt: 'submitted',
  };
  const draft = {
    id: 'a',
    text: 'New thought',
    target: { type: 'page' },
    base: annotationRecordKey(original),
    submittedRecord: annotationRecordKey(submitted),
    attempted: true,
  };
  it('does not acknowledge the old disk version after reload', () => {
    expect(annotationDraftSaved(draft, [original])).toBe(false);
    expect(annotationDraftSaved(draft, [submitted])).toBe(true);
    expect(annotationDraftCanApply(draft, original)).toBe(true);
    expect(annotationDraftCanApply(draft, submitted)).toBe(true);
  });
  it('keeps newer text or a changed target even if the prior attempt reached disk', () => {
    expect(
      annotationDraftSaved({ ...draft, text: 'Even newer thought' }, [
        submitted,
      ])
    ).toBe(false);
    expect(
      annotationDraftSaved({ ...draft, target: { type: 'text' } }, [submitted])
    ).toBe(false);
  });
  it('rejects changed/deleted records and unexpected ID collisions', () => {
    expect(
      annotationDraftCanApply(draft, {
        ...original,
        extra: 'changed elsewhere',
      })
    ).toBe(false);
    expect(annotationDraftCanApply(draft, undefined)).toBe(false);
    const fresh = { id: 'new', text: 'New', target: { type: 'page' } };
    expect(annotationDraftCanApply(fresh, undefined)).toBe(true);
    expect(annotationDraftCanApply(fresh, { ...fresh })).toBe(false);
  });
  it('recognizes confirmed legacy journals but never guesses an unknown edit base', () => {
    const legacy = {
      ...draft,
      base: annotationRecordKey(submitted),
      submittedRecord: undefined,
    };
    expect(annotationDraftSaved(legacy, [submitted])).toBe(true);
    expect(annotationDraftSaved(legacy, [original])).toBe(false);
    expect(annotationDraftCanApply(legacy, original)).toBe(false);
    expect(
      annotationDraftSaved({ ...legacy, base: 'invalid JSON' }, [original])
    ).toBe(false);
  });
});
