/** One version's part of CHANGELOG.md: `## v1.1.0 — 2026-12-12`. */
export type ChangelogSection = {
  /** `Unreleased` or a version such as `v1.1.0`. */
  version: string;
  date?: string;
  groups: { title: string; items: string[] }[];
};

/**
 * Splits CHANGELOG.md into versions, each with its `###` groups and their
 * list items (one entry per `- ` line). Text before the first `##` and
 * empty groups are left out.
 */
export function changelogSections(markdown: string): ChangelogSection[] {
  const sections: ChangelogSection[] = [];
  let section: ChangelogSection | undefined;
  let group: ChangelogSection['groups'][number] | undefined;
  for (const line of markdown.split('\n')) {
    const heading = /^## (\S+)(?:\s+[—-]\s+(\d{4}-\d{2}-\d{2}))?\s*$/.exec(
      line
    );
    if (heading) {
      section = { version: heading[1], date: heading[2], groups: [] };
      sections.push(section);
      group = undefined;
      continue;
    }
    if (!section) continue;
    const title = /^### (.+)$/.exec(line);
    if (title) {
      group = { title: title[1].trim(), items: [] };
      section.groups.push(group);
      continue;
    }
    if (line.startsWith('- ')) {
      if (!group) {
        group = { title: '', items: [] };
        section.groups.push(group);
      }
      group.items.push(line.slice(2).trim());
    }
  }
  for (const item of sections)
    item.groups = item.groups.filter((entry) => entry.items.length);
  return sections;
}

/** `code`, **bold** and plain text runs of one changelog item. */
export function inlineRuns(text: string) {
  const runs: { kind: 'text' | 'code' | 'strong'; text: string }[] = [];
  const pattern = /`([^`]+)`|\*\*([^*]+)\*\*/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last)
      runs.push({ kind: 'text', text: text.slice(last, match.index) });
    runs.push(
      match[1] !== undefined
        ? { kind: 'code', text: match[1] }
        : { kind: 'strong', text: match[2] }
    );
    last = match.index + match[0].length;
  }
  if (last < text.length) runs.push({ kind: 'text', text: text.slice(last) });
  return runs;
}
