import { describe, expect, it } from 'vitest';
import { linkText, readableUrl } from './EditableLink';

describe('linkText', () => {
  it('joins nested text and treats whitespace-only links as empty', () => {
    expect(
      linkText({ children: [{ text: 'a' }, { children: [{ text: 'b' }] }] })
    ).toBe('ab');
    expect(linkText({ children: [{ text: ' ' }] })).toBe('');
    expect(linkText({})).toBe('');
  });

  it('decodes percent-escapes for display and keeps broken ones', () => {
    expect(readableUrl('https://x.org/%E8%BD%AF.md')).toBe(
      'https://x.org/软.md'
    );
    expect(readableUrl('https://x.org/%E8')).toBe('https://x.org/%E8');
    expect(readableUrl('')).toBeUndefined();
  });
});
