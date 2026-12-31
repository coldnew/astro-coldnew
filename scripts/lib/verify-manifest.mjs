/**
 * Declarative list of the `verify:notes` acceptance steps, in run order.
 *
 * The only source of the `verify:notes` steps: `npm run verify:notes` runs
 * `scripts/verify/verify-all.mjs` over this list.
 *
 * A step is one of:
 * - `{ npmScript, group, prerequisite? }`: runs `npm run <npmScript>`.
 * - `{ script, group, env? }`: runs `node <script>` with `env` overrides.
 *
 * `serial: true` steps run alone after the parallel ones (timing-sensitive
 * under load). `prerequisite` steps stay selected when `--group` or `--only` narrows the
 * run, because the browser checks read the built `dist-notes` bundle.
 */

/** @typedef {{ npmScript: string, group: string, prerequisite?: boolean }} NpmStep */
/** @typedef {{ script: string, group: string, env?: Record<string, string>, serial?: boolean }} NodeStep */
/** @typedef {NpmStep | NodeStep} VerifyStep */

const firefox = (variable) => ({ [variable]: 'firefox' });

/** @returns {NodeStep} */
function check(group, name, env) {
  const script = `scripts/verify/${name}.mjs`;
  return env ? { script, group, env } : { script, group };
}

/** Runs alone after the parallel checks: times out under `--jobs` load. */
const alone = (step) => ({ ...step, serial: true });

/** @type {readonly VerifyStep[]} */
export const verifyNotesSteps = Object.freeze([
  // `npm run verify:cms` expands to these two steps.
  { npmScript: 'notes:build', group: 'build', prerequisite: true },
  check('writing', 'verify-cms-knowledge'),

  check('media', 'verify-notes-images'),
  check('media', 'verify-notes-image-input'),
  check('media', 'verify-notes-image-layout'),
  check('publication', 'verify-notes-publication'),
  check('publication', 'verify-notes-move-to-blog'),
  check('publication', 'verify-notes-publication-recovery'),
  check('publication', 'verify-notes-authorship'),
  check('ai', 'verify-notes-ai'),
  check('ai', 'verify-notes-ai-status'),
  check('ai', 'verify-notes-workspace-ai'),
  check('writing', 'verify-notes-lists'),
  check('writing', 'verify-notes-context'),
  check('media', 'verify-notes-twitter'),
  check('media', 'verify-notes-github'),
  check('media', 'verify-notes-x-layout'),
  alone(check('writing', 'verify-notes-source')),
  check('writing', 'verify-notes-source', firefox('SOURCE_BROWSER')),
  check('writing', 'verify-notes-deletion'),
  check('writing', 'verify-notes-deletion', firefox('DELETION_BROWSER')),
  check('media', 'verify-notes-video'),
  check('media', 'verify-notes-video', firefox('VIDEO_BROWSER')),
  check('media', 'verify-notes-x-grid'),
  check('finance', 'verify-notes-finance'),
  check('finance', 'verify-notes-finance-entry-sheet'),
  alone(check('storage', 'verify-workspace-paths')),
  check('storage', 'verify-workspace-backup'),
  check('storage', 'verify-notes-history'),
  check('navigation', 'verify-notes-quick-search'),
  check('navigation', 'verify-notes-page-links'),
  check('storage', 'verify-notes-link-rename-recovery'),
  check('storage', 'verify-notes-drafts'),
  check('storage', 'verify-notes-local-drafts'),
  check('storage', 'verify-notes-tab-ownership'),
  check('storage', 'verify-notes-save-state'),
  check('navigation', 'verify-notes-catalog'),
  check('git', 'verify-notes-git'),
  check('git', 'verify-notes-git-fetch'),
  check('git', 'verify-notes-git-push'),
  check('git', 'verify-notes-git-commit'),
  check('git', 'verify-notes-git-restore'),
  check('storage', 'verify-notes-trash-restore'),
  check('storage', 'verify-notes-conflicts'),
  check('writing', 'verify-notes-format'),
  check('writing', 'verify-notes-blocks'),
  check('writing', 'verify-notes-tables'),
  check('writing', 'verify-notes-decor'),
  check('writing', 'verify-notes-paste'),
  check('navigation', 'verify-notes-tree'),
  check('storage', 'verify-notes-versions'),
  check('publication', 'verify-notes-frontmatter'),
  check('media', 'verify-notes-x-media'),
  check('navigation', 'verify-notes-library'),
  check('ai', 'verify-notes-chat'),
  check('storage', 'verify-notes-live'),
  check('navigation', 'verify-notes-toc'),
  check('appearance', 'verify-notes-theme'),
  check('appearance', 'verify-notes-colors'),
  check('writing', 'verify-notes-cross-selection'),
  check('writing', 'verify-notes-mentions'),
  check('writing', 'verify-notes-emoji'),
  check('navigation', 'verify-notes-find'),
  check('writing', 'verify-notes-dnd'),
  check('appearance', 'verify-notes-page-settings'),
  check('appearance', 'verify-notes-title-tap'),
  check('writing', 'verify-notes-footnotes'),
  check('workflow', 'verify-notes-templates'),
  check('workflow', 'verify-notes-template-scope'),
  check('workflow', 'verify-notes-template-gallery'),
  check('workflow', 'verify-notes-daily'),
  check('workflow', 'verify-notes-preferences'),
  check('workflow', 'verify-notes-about'),
  check('workflow', 'verify-notes-inbox'),
  check('workflow', 'verify-notes-tasks'),
  check('navigation', 'verify-notes-unlinked'),
  check('navigation', 'verify-notes-peek'),
  check('navigation', 'verify-notes-commands'),
  check('database', 'verify-notes-database'),
  check('database', 'verify-notes-db-deletion'),
  check('database', 'verify-notes-db-views'),
  check('database', 'verify-notes-db-layouts'),
  check('database', 'verify-notes-db-relations'),
  check('database', 'verify-notes-db-formulas'),
  check('database', 'verify-notes-db-linked'),
  check('database', 'verify-notes-db-csv'),
  check('database', 'verify-notes-db-templates'),
  check('writing', 'verify-notes-annotations'),
  check('writing', 'verify-notes-annotations', firefox('TEST_BROWSER')),
  check('ai', 'verify-notes-summary'),
  check('ai', 'verify-notes-summary', firefox('TEST_BROWSER')),
  check('database', 'verify-notes-leetcode'),
  check('database', 'verify-notes-leetcode', firefox('TEST_BROWSER')),
  check('mobile', 'verify-notes-mobile-topbar'),
  check('mobile', 'verify-notes-ios-selection'),
  check('writing', 'verify-notes-diary'),
  check('writing', 'verify-notes-diary-offline-sync'),
  check('writing', 'verify-notes-offline-reads'),
  check('mobile', 'verify-companion'),
]);

/** Group names in first-appearance order. */
export function verifyGroups(steps = verifyNotesSteps) {
  return [...new Set(steps.map((step) => step.group))];
}
