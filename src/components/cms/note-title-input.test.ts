import { describe, expect, it } from 'vitest';
import { nextTitle } from './note-title-input';

describe('nextTitle', () => {
  it('keeps ordinary typing', () => {
    expect(nextTitle('Tri', 'Trip')).toEqual({ title: 'Trip', toBody: false });
  });
  it('treats one inserted line break as Return, anywhere in the title', () => {
    expect(nextTitle('Trip', 'Trip\n')).toEqual({
      title: 'Trip',
      toBody: true,
    });
    expect(nextTitle('Trip', 'Tr\nip')).toEqual({
      title: 'Trip',
      toBody: true,
    });
    expect(nextTitle('Trip', 'Trip\r\n')).toEqual({
      title: 'Trip',
      toBody: true,
    });
  });
  it('turns pasted line breaks into spaces', () => {
    expect(nextTitle('', 'Day one\nPacking list')).toEqual({
      title: 'Day one Packing list',
      toBody: false,
    });
    expect(nextTitle('Trip', 'Trip notes\n\n')).toEqual({
      title: 'Trip notes',
      toBody: false,
    });
  });
});
