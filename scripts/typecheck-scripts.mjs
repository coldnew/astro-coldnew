#!/usr/bin/env node
/**
 * Type check of the notes server runtime modules (MNT06).
 *
 * `tsconfig.scripts.json` starts from the server entry points and follows
 * their imports. A JavaScript module is checked when it starts with
 * `// @ts-check`; this script keeps that set explicit:
 *
 * - every runtime module under `scripts/` is either in COVERED or in
 *   EXCLUDED (a new module must be placed in one of them);
 * - every COVERED module carries `// @ts-check` and no EXCLUDED one does;
 * - the program has no type errors.
 *
 * Run: `node scripts/typecheck-scripts.mjs` (the same check as
 * `npx tsc -p tsconfig.scripts.json`, plus the list checks above).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Runtime modules checked with `// @ts-check`. */
export const COVERED = [
  'scripts/ai-context.mjs',
  'scripts/ai-service.mjs',
  'scripts/ai-tags.mjs',
  'scripts/allowed-clients.mjs',
  'scripts/api/ai-routes.mjs',
  'scripts/api/asset-routes.mjs',
  'scripts/api/card-routes.mjs',
  'scripts/api/chat-routes.mjs',
  'scripts/api/daily-routes.mjs',
  'scripts/api/database-routes.mjs',
  'scripts/api/error-response.mjs',
  'scripts/api/finance-routes.mjs',
  'scripts/api/git-routes.mjs',
  'scripts/api/index-routes.mjs',
  'scripts/api/json-body.mjs',
  'scripts/api/leetcode-routes.mjs',
  'scripts/api/link-routes.mjs',
  'scripts/api/move-routes.mjs',
  'scripts/api/page-routes.mjs',
  'scripts/api/publication-routes.mjs',
  'scripts/api/route-table.mjs',
  'scripts/api/stream-routes.mjs',
  'scripts/api/trash-routes.mjs',
  'scripts/api/upload-routes.mjs',
  'scripts/api/workspace-routes.mjs',
  'scripts/archify-runner.mjs',
  'scripts/atomic-json.mjs',
  'scripts/attachment-types.mjs',
  'scripts/attachment-write.mjs',
  'scripts/blog-deploy.mjs',
  'scripts/bookmark-service.mjs',
  'scripts/card-cache.mjs',
  'scripts/chat-agent.mjs',
  'scripts/chat-note-tools.mjs',
  'scripts/chat-store.mjs',
  'scripts/cms-dev-server.mjs',
  'scripts/content-errors.mjs',
  'scripts/content-policy.mjs',
  'scripts/content-store.mjs',
  'scripts/daily-notes.mjs',
  'scripts/database-operations.mjs',
  'scripts/database-snapshot.mjs',
  'scripts/databases.mjs',
  'scripts/diagram-store.mjs',
  'scripts/diagram-tools.mjs',
  'scripts/file-operation-receipts.mjs',
  'scripts/finance-currencies.mjs',
  'scripts/finance-store/receipts.mjs',
  'scripts/finance-store/reconcile.mjs',
  'scripts/finance-store/rules.mjs',
  'scripts/finance-store/values.mjs',
  'scripts/git-commit-worker.mjs',
  'scripts/git-note-restore.mjs',
  'scripts/github-service.mjs',
  'scripts/heif-image.mjs',
  'scripts/inbox.mjs',
  'scripts/leetcode-importer.mjs',
  'scripts/leetcode-runner.mjs',
  'scripts/leetcode-service.mjs',
  'scripts/lib/note-timing.mjs',
  'scripts/link-rename-operations.mjs',
  'scripts/link-titles.mjs',
  'scripts/note-deltas.mjs',
  'scripts/note-history.mjs',
  'scripts/note-paths.mjs',
  'scripts/note-references.mjs',
  'scripts/notes-listen.mjs',
  'scripts/notion-importer.mjs',
  'scripts/page-backlinks.mjs',
  'scripts/page-index.mjs',
  'scripts/page-position.mjs',
  'scripts/process-group.mjs',
  'scripts/publication-lock.mjs',
  'scripts/publication-store.mjs',
  'scripts/reliable-note-save.mjs',
  'scripts/repo-access.mjs',
  'scripts/task-toggle.mjs',
  'scripts/trash-operations.mjs',
  'scripts/trash-recovery.mjs',
  'scripts/trash-review.mjs',
  'scripts/twitter-service.mjs',
  'scripts/unlinked-mentions.mjs',
  'scripts/workspace-backup.mjs',
  'scripts/workspace-blueprints.mjs',
  'scripts/workspace-content-store.mjs',
  'scripts/workspace-git-commits.mjs',
  'scripts/workspace-git-pull-preview.mjs',
  'scripts/workspace-git-pull-verify.mjs',
  'scripts/workspace-git-remote-fetch.mjs',
  'scripts/workspace-git-remote-plans.mjs',
  'scripts/workspace-git-remote-push.mjs',
  'scripts/workspace-git-remote.mjs',
  'scripts/workspace-git.mjs',
  'scripts/workspace-paths.mjs',
  'scripts/workspace-presence.mjs',
  'scripts/workspace-registry.mjs',
  'scripts/workspace-transition.mjs',
  'scripts/workspace-watcher.mjs',
  'scripts/writer-lock.mjs',
];

/**
 * Runtime modules not checked yet (TODO MNT06, see docs/tasks.md). The
 * `finance-*` modules, including the `finance-store/` modules split out in
 * MNT08, have not had type annotations added yet; `ai-summary` and
 * `workspace-api` wait for the bug fixes being made in them.
 */
export const EXCLUDED = [
  'scripts/ai-summary.mjs',
  'scripts/finance-api.mjs',
  'scripts/finance-import.mjs',
  'scripts/finance-market.mjs',
  'scripts/finance-source.mjs',
  'scripts/finance-store.mjs',
  'scripts/finance-store/accounts.mjs',
  'scripts/finance-store/budgets.mjs',
  'scripts/finance-store/categories.mjs',
  'scripts/finance-store/imports.mjs',
  'scripts/finance-store/investments.mjs',
  'scripts/finance-store/market.mjs',
  'scripts/finance-store/overview.mjs',
  'scripts/finance-store/rates.mjs',
  'scripts/finance-store/reports.mjs',
  'scripts/finance-store/schedules.mjs',
  'scripts/finance-store/schema.mjs',
  'scripts/finance-store/transactions.mjs',
  'scripts/workspace-api.mjs',
];

const PRAGMA = /^(#![^\n]*\n)?\/\/ @ts-check\n/;

/**
 * Builds the program and returns the problems: list mismatches first, then
 * type errors, as printable text.
 *
 * @returns {{ problems: string[], covered: number, excluded: number }}
 */
export function typecheckScripts() {
  const configPath = path.join(repo, 'tsconfig.scripts.json');
  const config = ts.getParsedCommandLineOfConfigFile(configPath, undefined, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
      throw new Error(
        ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')
      );
    },
  });
  if (!config) throw new Error(`Cannot read ${configPath}`);
  const program = ts.createProgram({
    rootNames: config.fileNames,
    options: config.options,
    projectReferences: config.projectReferences,
  });
  /** @type {string[]} */
  const problems = [];
  const runtime = program
    .getSourceFiles()
    .map((file) => path.relative(repo, file.fileName).split(path.sep).join('/'))
    .filter((file) => /^scripts\/.*\.mjs$/.test(file));
  const covered = new Set(COVERED);
  const excluded = new Set(EXCLUDED);
  for (const file of COVERED)
    if (excluded.has(file))
      problems.push(`${file}: in both COVERED and EXCLUDED`);
  for (const file of runtime)
    if (!covered.has(file) && !excluded.has(file))
      problems.push(
        `${file}: runtime module in neither COVERED nor EXCLUDED (scripts/typecheck-scripts.mjs)`
      );
  for (const file of [...COVERED, ...EXCLUDED]) {
    let text;
    try {
      text = readFileSync(path.join(repo, file), 'utf8');
    } catch {
      problems.push(`${file}: listed but missing`);
      continue;
    }
    if (covered.has(file) && !PRAGMA.test(text))
      problems.push(`${file}: COVERED but does not start with // @ts-check`);
    if (excluded.has(file) && /^\/\/ @ts-check$/m.test(text))
      problems.push(`${file}: EXCLUDED but marked // @ts-check`);
  }
  const diagnostics = ts.getPreEmitDiagnostics(program);
  if (diagnostics.length)
    problems.push(
      ts.formatDiagnostics(diagnostics, {
        getCanonicalFileName: (name) => name,
        getCurrentDirectory: () => repo,
        getNewLine: () => '\n',
      })
    );
  return { problems, covered: COVERED.length, excluded: EXCLUDED.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { problems, covered, excluded } = typecheckScripts();
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exitCode = 1;
  } else
    console.log(
      `scripts type check passed: ${covered} modules checked, ${excluded} excluded`
    );
}
