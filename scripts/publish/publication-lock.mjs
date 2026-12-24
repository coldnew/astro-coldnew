// @ts-check
import { withWriterLock } from '../workspace/writer-lock.mjs';

/**
 * Status/export reads one atomic manifest and immutable files without a lock.
 *
 * @template T
 * @param {string} root
 * @param {() => Promise<T>} operation
 * @returns {Promise<T>}
 */
export function withPublicationLock(root, operation) {
  return withWriterLock(root, operation, {
    name: '.publication-writer.sqlite',
    label: '公開快照',
    codePrefix: 'PUBLICATION',
  });
}
