import { expect, test } from 'vitest';
import { formatBytes, safeSrc } from '../../src/components/Attachments';
import {
  ATTACHMENT_EXTENSIONS,
  attachmentKind,
  HTML_SANDBOX_CSP,
  INLINE,
  sandboxed,
} from './attachment-types.mjs';

test('attachment kinds, inline types and what is never an attachment', () => {
  expect(attachmentKind('.PDF')).toBe('pdf');
  expect(attachmentKind('.m4a')).toBe('audio');
  expect(attachmentKind('.png')).toBe('image');
  expect(attachmentKind('.svg')).toBe('file');
  expect(attachmentKind('.zip')).toBe('file');
  expect(INLINE('.pdf')).toBe(true);
  expect(INLINE('.docx')).toBe(false);
  // HTML pages (interactive diagrams) are attachments shown inline, and are
  // always served sandboxed: scripts run, but never with the app's origin.
  expect(ATTACHMENT_EXTENSIONS.has('.html')).toBe(true);
  expect(INLINE('.html')).toBe(true);
  expect(sandboxed('.HTML')).toBe(true);
  expect(sandboxed('.png')).toBe(false);
  expect(HTML_SANDBOX_CSP).toMatch(/^sandbox /);
  expect(HTML_SANDBOX_CSP).not.toContain('allow-same-origin');
  for (const note of ['.md', '.mdx', '.htm', '.exe', ''])
    expect(ATTACHMENT_EXTENSIONS.has(note)).toBe(false);
});

test('public attachment links accept paths and http(s) only; sizes read well', () => {
  expect(safeSrc('note/a.pdf')).toBe('note/a.pdf');
  expect(safeSrc('/blog/_assets/a.pdf')).toBe('/blog/_assets/a.pdf');
  expect(safeSrc('https://x.dev/a.mp3')).toBe('https://x.dev/a.mp3');
  for (const bad of ['javascript:alert(1)', 'data:x', '//evil/a', undefined])
    expect(safeSrc(bad)).toBe('');
  expect(formatBytes(512)).toBe('512 B');
  expect(formatBytes(1536)).toBe('1.5 KB');
  expect(formatBytes(50 * 1024 * 1024)).toBe('50 MB');
  expect(formatBytes('x')).toBe('');
});
