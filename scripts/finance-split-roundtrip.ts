import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect } from 'vitest';
import { validateFinanceSource } from './finance-source.mjs';
import {
  canonicalFinanceSource,
  joinFinanceSource,
  splitFinanceSource,
} from './finance-split.mjs';

/** The ledger a test left behind survives split → join unchanged, and splits to the same bytes again. */
export async function expectSplitRoundTrip(root: string) {
  const value = validateFinanceSource(
    JSON.parse(await readFile(path.join(root, 'finance/ledger.json'), 'utf8'))
  );
  const files = splitFinanceSource(value);
  const joined = joinFinanceSource(files);
  expect(canonicalFinanceSource(joined)).toEqual(canonicalFinanceSource(value));
  expect(splitFinanceSource(joined)).toEqual(files);
}
