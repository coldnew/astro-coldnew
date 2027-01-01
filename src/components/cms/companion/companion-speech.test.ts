import { expect, test } from 'vitest';
import {
  mouthFromTimeDomain,
  sentenceEnd,
  visemeFromFrequency,
} from './companion-speech';

test('sentenceEnd finds where the finished sentences of a growing reply end', () => {
  expect(sentenceEnd('嘿嘿，好舒', 0)).toBe(0);
  expect(sentenceEnd('嘿嘿，好舒服。我們去', 0)).toBe(7);
  expect(sentenceEnd('嘿嘿，好舒服。我們去看夕陽吧！明', 7)).toBe(15);
  expect(sentenceEnd('好舒服。', 4)).toBe(4);
  expect(sentenceEnd('Really? Yes!', 0)).toBe(12);
});

test('mouthFromTimeDomain opens with loud samples and stays shut in silence', () => {
  expect(mouthFromTimeDomain(Uint8Array.from({ length: 32 }, () => 128))).toBe(
    0
  );
  expect(
    mouthFromTimeDomain(Uint8Array.from({ length: 32 }, () => 255))
  ).toBeGreaterThan(0.8);
});

test('visemeFromFrequency picks ou, aa or ih from the loudest band', () => {
  const bins = (from: number, to: number) => {
    const data = new Uint8Array(128);
    const hz = 48000 / 2 / data.length;
    for (let i = Math.floor(from / hz); i < Math.ceil(to / hz); i += 1)
      data[i] = 200;
    return data;
  };
  expect(visemeFromFrequency(bins(200, 800), 48000)).toBe('ou');
  expect(visemeFromFrequency(bins(800, 2000), 48000)).toBe('aa');
  expect(visemeFromFrequency(bins(2000, 4500), 48000)).toBe('ih');
});
