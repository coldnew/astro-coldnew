import { expect, it } from 'vitest';
import { fitSide, receiptFile } from './receipt-photo';

it('shrinks only large photos, keeping the aspect', () => {
  expect(fitSide(4032, 3024)).toBeCloseTo(1600 / 4032);
  expect(fitSide(1000, 800)).toBe(1);
});

it('leaves PDFs and GIFs as they are', async () => {
  const pdf = new File(['%PDF-1.4'], 'bill.pdf', { type: 'application/pdf' });
  expect(await receiptFile(pdf)).toBe(pdf);
  const gif = new File(['GIF89a'], 'a.gif', { type: 'image/gif' });
  expect(await receiptFile(gif)).toBe(gif);
});
