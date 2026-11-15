import { parseVersion } from './release-version.mjs';

export function assertFinalNotes(notes) {
  if (!notes.trim() || !/^\s*[-*] \S/m.test(notes))
    throw new Error('Final release notes must contain a nonempty list.');
  if (
    /發版基準草稿|尚未建立 tag|待定|待填|\b(TODO|TBD|FIXME|PLACEHOLDER)\b|\[ \]|^(?:[-*]\s*)?草稿\s*$/im.test(
      notes
    )
  )
    throw new Error('Release notes contain unfinished draft markers.');
  if (/^## /m.test(notes))
    throw new Error(
      'Release notes may contain ### categories, not ## version headings.'
    );
  return notes.trim();
}
export function assertDate(date) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') ||
    new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date
  )
    throw new Error('Expected a valid UTC date YYYY-MM-DD.');
  return date;
}
export function releaseSection(changelog, version) {
  parseVersion(version);
  const sections = [...changelog.matchAll(/^## (.+)$/gm)];
  const matching = sections.filter((item) =>
    item[1].startsWith(`v${version} — `)
  );
  if (matching.length !== 1)
    throw new Error(
      'Expected exactly one finalized changelog version section.'
    );
  const match = matching[0];
  const date = match[1].slice(`v${version} — `.length);
  assertDate(date);
  const next = sections.find((item) => item.index > match.index);
  const notes = changelog
    .slice(match.index + match[0].length, next?.index)
    .trim();
  assertFinalNotes(notes);
  return { date, notes };
}
/** Explicit reviewed notes replace Unreleased and an optional initial baseline draft. */
export function prepareChangelog(changelog, version, date, notes) {
  parseVersion(version);
  assertDate(date);
  assertFinalNotes(notes);
  const sections = [...changelog.matchAll(/^## (.+)$/gm)];
  if (
    sections[0]?.[1] !== 'Unreleased' ||
    sections.filter((item) => item[1] === 'Unreleased').length !== 1
  )
    throw new Error('Expected one leading Unreleased section.');
  const target = sections.filter((item) =>
    new RegExp(`^v${version.replaceAll('.', '\\.')}($|[ —])`).test(item[1])
  );
  if (
    target.length > 1 ||
    (target.length === 1 &&
      !(
        version === '0.1.0' &&
        target[0][1] === 'v0.1.0 — 發版基準草稿，尚未建立 tag'
      ))
  )
    throw new Error(
      'Changelog version already exists or has an unrecognized draft heading.'
    );
  if (target.length && sections[1] !== target[0])
    throw new Error('Baseline draft must immediately follow Unreleased.');
  const keep = target.length ? sections[2]?.index : sections[1]?.index;
  const result = `${changelog.slice(0, sections[0].index)}## Unreleased\n\n## v${version} — ${date}\n\n${notes.trim()}\n${keep === undefined ? '' : `\n${changelog.slice(keep).trimEnd()}\n`}`;
  releaseSection(result, version);
  return result;
}
