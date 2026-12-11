import { expect, it } from 'vitest';
import {
  chainSteps,
  escapeAnnotation,
  escapeProperty,
  failureTail,
} from './run-verify-notes.mjs';

it('splits the verify chain, keeping per-step environment', () => {
  expect(
    chainSteps('npm run a && TEST_BROWSER=firefox node b.mjs &&node c.mjs')
  ).toEqual(['npm run a', 'TEST_BROWSER=firefox node b.mjs', 'node c.mjs']);
});

it('escapes annotation text so it stays one workflow command', () => {
  expect(escapeAnnotation('50% done\r\nnext')).toBe('50%25 done%0D%0Anext');
  expect(escapeProperty('failed: a, b')).toBe('failed%3A a%2C b');
});

it('keeps the end of the output without colours or warnings', () => {
  const output = [
    'first',
    '(node:1) Warning: deprecated',
    '(Use `node --trace-warnings ...`)',
    '\u001b[2m  - waiting for locator\u001b[22m',
    'AssertionError: last',
    '',
  ].join('\n');
  expect(failureTail(output, 2)).toBe(
    '  - waiting for locator\nAssertionError: last'
  );
});
