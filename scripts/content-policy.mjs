// @ts-check
import fs from 'node:fs';
import path from 'node:path';

/** @param {Record<string, unknown>} data frontmatter or a folder's meta.json */
export function isPublicData(data) {
  return (
    data.draft !== true &&
    data.draft !== 'true' &&
    data.published !== false &&
    data.published !== 'false' &&
    !data.deletedAt
  );
}

/**
 * @param {string} filePath
 * @param {string} root
 */
export function isPublicFile(filePath, root) {
  let dir = path.dirname(filePath);
  while (dir === root || dir.startsWith(`${root}${path.sep}`)) {
    const meta = path.join(dir, 'meta.json');
    if (
      fs.existsSync(meta) &&
      !isPublicData(JSON.parse(fs.readFileSync(meta, 'utf8')))
    )
      return false;
    if (dir === root) break;
    dir = path.dirname(dir);
  }
  return true;
}
