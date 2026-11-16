import { expect, it } from 'vitest';
import { HttpError, sourceReadFailure } from './source-read-failure';

it('treats only an answered not-found as a missing source', () => {
  expect(sourceReadFailure(new HttpError('404: Document not found', 404))).toBe(
    'missing'
  );
  expect(sourceReadFailure(new HttpError('410: Gone', 410))).toBe('missing');
  // The status is read from the response, never guessed from the text.
  expect(sourceReadFailure(new Error('404: Document not found'))).toBe(
    'failed'
  );
});

it('treats a request without an answer as a lost connection', () => {
  expect(sourceReadFailure(new TypeError('Failed to fetch'))).toBe('offline');
  expect(
    sourceReadFailure(new DOMException('signal timed out', 'TimeoutError'))
  ).toBe('offline');
  expect(sourceReadFailure(new DOMException('aborted', 'AbortError'))).toBe(
    'offline'
  );
});

it('treats other answers as neither missing nor offline', () => {
  for (const status of [400, 401, 403, 409, 500, 502, 503])
    expect(sourceReadFailure(new HttpError(`${status}: no`, status))).toBe(
      'failed'
    );
  // A proxy page instead of JSON, or anything unexpected.
  expect(sourceReadFailure(new SyntaxError('Unexpected token <'))).toBe(
    'failed'
  );
  expect(sourceReadFailure('boom')).toBe('failed');
  expect(sourceReadFailure(undefined)).toBe('failed');
});

it('keeps the message other callers already show', () => {
  const error = new HttpError('404: Document not found', 404);
  expect(error).toBeInstanceOf(Error);
  expect(error.message).toBe('404: Document not found');
});
