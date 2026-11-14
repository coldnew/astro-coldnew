/** All intervals are within one clock. Controller intervals use receipt of browser notices. */
export function statistics(values) {
  const sorted = values
    .filter((value) => Number.isFinite(value) && value >= 0)
    .sort((a, b) => a - b);
  if (!sorted.length) return { count: 0, median: null, p95: null };
  return {
    count: sorted.length,
    median: +sorted[Math.floor(sorted.length / 2)].toFixed(3),
    p95: +sorted[Math.ceil(sorted.length * 0.95) - 1].toFixed(3),
  };
}
export function serverDurations(header = '') {
  const names = new Set([
    'save',
    'queue',
    'validation',
    'checkpoint',
    'write',
    'receipt',
    'serialization',
  ]);
  return Object.fromEntries(
    header.split(',').flatMap((part) => {
      const match = /^\s*note-([a-z]+);dur=([0-9.]+)\s*$/.exec(part);
      return match && names.has(match[1]) && Number.isFinite(+match[2])
        ? [[match[1], +match[2]]]
        : [];
    })
  );
}
const interval = (a, b) =>
  a && b && b.at >= a.at ? +(b.at - a.at).toFixed(3) : null;
export function sampleMetrics({
  writer,
  writerInputAt,
  readers,
  requestId,
  revision,
  controller,
  bytes,
  server,
}) {
  const confirmed = writer.find(
    (entry) =>
      entry.phase === 'confirmed' &&
      entry.requestId === requestId &&
      entry.revision === revision
  );
  const request = writer.find(
    (entry) => entry.phase === 'request' && entry.requestId === requestId
  );
  const response = writer.find(
    (entry) => entry.phase === 'response' && entry.requestId === requestId
  );
  const editorInput = writer.findLast(
    (entry) => entry.phase === 'input' && (!request || entry.at <= request.at)
  );
  const input = Number.isFinite(writerInputAt)
    ? { at: writerInputAt }
    : editorInput;
  const scheduled = writer.findLast(
    (entry) =>
      entry.phase === 'scheduled' && (!request || entry.at <= request.at)
  );
  return {
    requestId,
    revision,
    server,
    bytes,
    writer: {
      nativeInputToEditorChangeMs: interval(input, editorInput),
      inputToRequestMs: interval(input, request),
      scheduledToRequestMs: interval(scheduled, request),
      requestToResponseMs: interval(request, response),
      inputToConfirmedMs: interval(input, confirmed),
    },
    readers: readers.map((reader, index) => {
      const sse = reader.trace.find(
        (entry) => entry.phase === 'sse' && entry.revision === revision
      );
      const apply = reader.trace.find(
        (entry) => entry.phase === 'apply-end' && entry.revision === revision
      );
      const delivered = sse && { at: sse.at - (sse.duration ?? 0) };
      const fallbacks = reader.trace
        .filter(
          (entry) =>
            entry.phase === 'fallback' &&
            (entry.revision === revision || entry.reason === 'reconcile')
        )
        .map((entry) => entry.reason);
      const inputNotice = controller[0]?.input;
      const notice = controller[index + 1];
      return {
        visibility: reader.visibility,
        visibilityModel: reader.visibilityModel,
        sseToApplyMs: interval(delivered, apply),
        sseToDomMs: interval(
          delivered,
          reader.domAt == null ? null : { at: reader.domAt }
        ),
        sseToFrameOpportunityMs: interval(
          delivered,
          reader.frameAt == null ? null : { at: reader.frameAt }
        ),
        controllerInputToDomMs:
          Number.isFinite(inputNotice) &&
          Number.isFinite(notice?.dom) &&
          notice.dom >= inputNotice
            ? +(notice.dom - inputNotice).toFixed(3)
            : null,
        applyKind: apply?.kind ?? null,
        applyMs: apply?.duration ?? null,
        fallbackReasons: fallbacks,
        merges: reader.trace.filter(
          (entry) => entry.phase === 'merge' && entry.revision === revision
        ).length,
        conflicts: reader.trace.filter(
          (entry) => entry.phase === 'conflict' && entry.revision === revision
        ).length,
        sseJsonBytes: sse?.bytes ?? 0,
      };
    }),
  };
}
export function summarizeSamples(samples) {
  const readers = samples.flatMap((sample) => sample.readers);
  const fallbackReasons = {};
  for (const reader of readers)
    for (const reason of reader.fallbackReasons)
      fallbackReasons[reason] = (fallbackReasons[reason] ?? 0) + 1;
  return {
    samples: samples.length,
    writer: Object.fromEntries(
      [
        'nativeInputToEditorChangeMs',
        'inputToRequestMs',
        'scheduledToRequestMs',
        'requestToResponseMs',
        'inputToConfirmedMs',
      ].map((key) => [
        key,
        statistics(samples.map((sample) => sample.writer[key])),
      ])
    ),
    readers: Object.fromEntries(
      [
        'sseToApplyMs',
        'sseToDomMs',
        'sseToFrameOpportunityMs',
        'controllerInputToDomMs',
        'applyMs',
      ].map((key) => [key, statistics(readers.map((reader) => reader[key]))])
    ),
    server: Object.fromEntries(
      [
        'save',
        'queue',
        'validation',
        'checkpoint',
        'write',
        'receipt',
        'serialization',
      ].map((key) => [
        key,
        statistics(samples.map((sample) => sample.server[key])),
      ])
    ),
    bytes: Object.fromEntries(
      ['saveRequest', 'saveResponse', 'readResponses'].map((key) => [
        key,
        statistics(samples.map((sample) => sample.bytes[key])),
      ])
    ),
    sseJsonBytes: statistics(readers.map((reader) => reader.sseJsonBytes)),
    fallbacks: {
      affectedReaders: readers.filter((reader) => reader.fallbackReasons.length)
        .length,
      totalReaders: readers.length,
      reasons: fallbackReasons,
    },
    merges: readers.reduce((sum, reader) => sum + reader.merges, 0),
    conflicts: readers.reduce((sum, reader) => sum + reader.conflicts, 0),
  };
}
