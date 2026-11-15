import { expect, test } from 'vitest';
import { notesListenOptions } from './notes-listen.mjs';

test('accepts bare --host and explicit port without losing environment defaults', () => {
  expect(notesListenOptions(['--host', '--port', '4321'], {})).toEqual({
    host: '0.0.0.0',
    port: 4321,
  });
  expect(
    notesListenOptions(['--host=10.147.20.143', '--port=4321'], {
      NOTES_PORT: '4324',
    })
  ).toEqual({ host: '10.147.20.143', port: 4321 });
  expect(
    notesListenOptions([], {
      NOTES_HOST: '127.0.0.2',
      HOST: '0.0.0.0',
      NOTES_PORT: '0',
    })
  ).toEqual({ host: '127.0.0.2', port: 0 });
  expect(notesListenOptions([], {})).toEqual({ host: '127.0.0.1', port: 4324 });
});
test('rejects invalid listener parameters', () => {
  for (const args of [
    ['--port', 'NaN'],
    ['--port', '-1'],
    ['--port', '65536'],
    ['--host='],
    ['--unknown'],
  ])
    expect(() => notesListenOptions(args, {})).toThrow();
});
