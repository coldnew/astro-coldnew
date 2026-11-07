import { describe, expect, it } from 'vitest';
import {
  createTextTarget,
  projectAnnotationText,
} from './annotation-projection.mjs';
import { projectPublicAnnotations } from './public-annotations.mjs';

describe('public annotation boundary', () => {
  const body = 'Private context is public prose here. **Quote** and suffix.';
  const projection = projectAnnotationText(body);
  const start = projection.text.indexOf('Quote');
  const target = createTextTarget(projection, start, start + 5);
  const entry = { id: 'stable', text: 'Public thought', export: true, target };
  it('exports checked positions without private provenance or quote context', () => {
    const result = projectPublicAnnotations(
      [
        { ...entry, privateField: 'secret' },
        { id: 'private', text: 'hidden', export: false },
      ],
      body
    );
    expect(result).toEqual([
      {
        id: 'stable',
        text: 'Public thought',
        anchor: { start, end: start + 5, quoteHash: expect.any(String) },
      },
    ]);
    expect(JSON.stringify(result)).not.toMatch(
      /secret|hidden|prefix|suffix|sourceHash|quoteExact/
    );
  });
  it('blocks selected deleted quotes but ignores private unanchored records', () => {
    expect(() =>
      projectPublicAnnotations([entry], body.replace('Quote', 'Gone'))
    ).toThrow('待定位');
    expect(
      projectPublicAnnotations([{ ...entry, export: false }], 'Gone')
    ).toEqual([]);
  });
  it('preserves legacy page notes and rejects selected unknown records', () => {
    expect(
      projectPublicAnnotations(
        [{ id: 'old', text: ' memo ', export: true }],
        body
      )
    ).toEqual([{ id: 'old', text: 'memo' }]);
    expect(() =>
      projectPublicAnnotations([{ ...entry, version: 900 }], body)
    ).toThrow('格式不支援');
  });
});
