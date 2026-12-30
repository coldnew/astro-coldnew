import { describe, expect, it } from 'vitest';
import { appErrors } from './page-errors.mjs';

const origin = 'http://127.0.0.1:4000';
const collect = (...messages: string[]) => {
  const errors: string[] = [];
  const listen = appErrors(errors, origin);
  for (const message of messages) listen(new Error(message));
  return errors;
};

describe('appErrors', () => {
  it('ignores loads a navigation cut off on the notes server', () => {
    expect(
      collect(
        'Fetch API cannot load http://127.0.0.1:4000/api/x due to access control checks.',
        'error loading dynamically imported module: http://127.0.0.1:4000/assets/A-1.js',
        'Failed to fetch dynamically imported module: http://127.0.0.1:4000/assets/B-2.js'
      )
    ).toEqual([]);
  });

  it('keeps everything else, including another origin', () => {
    const other =
      'error loading dynamically imported module: http://cdn.example/assets/A.js';
    expect(collect('boom', other)).toEqual(['boom', other]);
  });
});
