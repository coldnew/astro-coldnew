import { withWriterLock } from './writer-lock.mjs';

/** Status/export reads one atomic manifest and immutable files without a lock. */
export function withPublicationLock(root, operation) {
  return withWriterLock(root, operation, {
    name: '.publication-writer.sqlite',
    label: '公開快照',
    codePrefix: 'PUBLICATION',
  });
}
