import { expect, test } from 'vitest';
import {
  sampleMetrics,
  serverDurations,
  statistics,
  summarizeSamples,
} from './sync-baseline.mjs';

test('keeps clocks separate and uses controller notices for a cross-client interval', () => {
  const sample = sampleMetrics({
    requestId: 'request',
    revision: 'revision',
    bytes: { saveRequest: 3, saveResponse: 4, readResponses: 5 },
    server: { save: 70 },
    writer: [
      { phase: 'input', at: 100000 },
      { phase: 'scheduled', at: 100001 },
      { phase: 'request', at: 100905, requestId: 'request' },
      { phase: 'response', at: 100980, requestId: 'request' },
      {
        phase: 'confirmed',
        at: 100981,
        requestId: 'request',
        revision: 'revision',
      },
    ],
    readers: [
      {
        visibility: 'visible',
        visibilityModel: 'native',
        trace: [
          {
            phase: 'sse',
            at: 22,
            duration: 2,
            revision: 'revision',
            bytes: 100,
          },
          {
            phase: 'apply-end',
            at: 25,
            revision: 'revision',
            duration: 3,
            kind: 'incremental',
          },
        ],
        domAt: 27,
        frameAt: 45,
      },
    ],
    controller: [{ input: 1000 }, { dom: 2050 }],
  });
  expect(sample.writer.inputToRequestMs).toBe(905);
  expect(sample.readers[0].sseToDomMs).toBe(7);
  expect(sample.readers[0].controllerInputToDomMs).toBe(1050);
  expect(sample.readers[0].sseToFrameOpportunityMs).toBe(25);
});
test('missing events remain unavailable rather than becoming zero latency', () => {
  const sample = sampleMetrics({
    requestId: 'x',
    revision: 'y',
    writer: [],
    readers: [
      {
        trace: [{ phase: 'fallback', reason: 'reconcile' }],
        domAt: 100,
        frameAt: null,
      },
    ],
    controller: [],
    bytes: {},
    server: {},
  });
  expect(sample.writer.inputToConfirmedMs).toBeNull();
  expect(sample.readers[0].sseToDomMs).toBeNull();
  expect(summarizeSamples([sample]).readers.sseToDomMs).toEqual({
    count: 0,
    median: null,
    p95: null,
  });
  expect(summarizeSamples([sample]).fallbacks.reasons).toEqual({
    reconcile: 1,
  });
});
test('only numeric allowlisted server timing is interpreted', () => {
  expect(
    serverDurations(
      'note-save;dur=10.5, note-queue;dur=2, private-title;dur=3, note-write;dur=NaN'
    )
  ).toEqual({ save: 10.5, queue: 2 });
  expect(statistics([null, undefined, -1, 1, 3, 5])).toEqual({
    count: 3,
    median: 3,
    p95: 5,
  });
});
