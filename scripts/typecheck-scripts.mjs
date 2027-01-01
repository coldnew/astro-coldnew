#!/usr/bin/env node
/**
 * Type check of the notes server runtime modules (MNT06).
 *
 * `tsconfig.scripts.json` starts from the server entry points and follows
 * their imports. A JavaScript module is checked when it starts with
 * `// @ts-check`. Since MNT06 part 1 every runtime module is checked:
 *
 * - every runtime module under `scripts/` is listed in COVERED (a new
 *   module that is not listed fails, so it cannot slip in unchecked);
 * - every listed module exists, is reached from the entry points and
 *   starts with `// @ts-check`;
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

/** The runtime modules, all checked with `// @ts-check`. */
export const COVERED = [
  'scripts/ai/ai-context.mjs',
  'scripts/ai/ai-profile.mjs',
  'scripts/ai/ai-service.mjs',
  'scripts/ai/ai-summary.mjs',
  'scripts/ai/ai-tags.mjs',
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
  'scripts/api/backup-routes.mjs',
  'scripts/api/upload-routes.mjs',
  'scripts/api/workspace-routes.mjs',
  'scripts/ai/agent-page-api.mjs',
  'scripts/ai/agent-tool-contract.mjs',
  'scripts/ai/agent-worker-client.mjs',
  'scripts/ai/agent-worker-server.mjs',
  'scripts/ai/agent-worker.mjs',
  'scripts/ai/archify-runner.mjs',
  'scripts/content/atomic-json.mjs',
  'scripts/content/attachment-types.mjs',
  'scripts/content/attachment-write.mjs',
  'scripts/publish/blog-deploy.mjs',
  'scripts/integrations/bookmark-service.mjs',
  'scripts/ai/browser-observation.mjs',
  'scripts/content/card-cache.mjs',
  'scripts/ai/chat-agent.mjs',
  'scripts/ai/chat-note-tools.mjs',
  'scripts/ai/chat-store.mjs',
  'scripts/cms-dev-server.mjs',
  'scripts/content/content-errors.mjs',
  'scripts/content/content-policy.mjs',
  'scripts/content/content-store.mjs',
  'scripts/content/daily-notes.mjs',
  'scripts/content/database-operations.mjs',
  'scripts/content/database-snapshot.mjs',
  'scripts/content/databases.mjs',
  'scripts/content/diagram-store.mjs',
  'scripts/content/diagram-tools.mjs',
  'scripts/content/error-log.mjs',
  'scripts/content/file-operation-receipts.mjs',
  'scripts/finance/finance-api.mjs',
  'scripts/finance/finance-currencies.mjs',
  'scripts/finance/finance-import.mjs',
  'scripts/finance/finance-history.mjs',
  'scripts/finance/finance-inbox.mjs',
  'scripts/finance/finance-review-note.mjs',
  'scripts/server-version.mjs',
  'scripts/finance/finance-logos.mjs',
  'scripts/finance/finance-market.mjs',
  'scripts/finance/finance-parse.mjs',
  'scripts/finance/finance-tiingo.mjs',
  'scripts/finance/finance-source.mjs',
  'scripts/finance/finance-split.mjs',
  'scripts/finance/finance-store.mjs',
  'scripts/finance/finance-store/accounts.mjs',
  'scripts/finance/finance-store/budgets.mjs',
  'scripts/finance/finance-store/categories.mjs',
  'scripts/finance/finance-store/imports.mjs',
  'scripts/finance/finance-store/investments.mjs',
  'scripts/finance/finance-store/market.mjs',
  'scripts/finance/finance-store/overview.mjs',
  'scripts/finance/finance-store/rates.mjs',
  'scripts/finance/finance-store/receipts.mjs',
  'scripts/finance/finance-store/reconcile.mjs',
  'scripts/finance/finance-store/reports.mjs',
  'scripts/finance/finance-store/rules.mjs',
  'scripts/finance/finance-store/goals.mjs',
  'scripts/finance/finance-store/payees.mjs',
  'scripts/finance/finance-store/tags.mjs',
  'scripts/integrations/market-history.mjs',
  'scripts/integrations/market-settings.mjs',
  'scripts/finance/finance-store/schedules.mjs',
  'scripts/finance/finance-store/schema.mjs',
  'scripts/finance/finance-store/transactions.mjs',
  'scripts/finance/finance-store/values.mjs',
  'scripts/content/git-commit-worker.mjs',
  'scripts/content/git-note-restore.mjs',
  'scripts/integrations/github-service.mjs',
  'scripts/content/heif-image.mjs',
  'scripts/content/image-preview.mjs',
  'scripts/content/inbox.mjs',
  'scripts/integrations/leetcode-importer.mjs',
  'scripts/integrations/leetcode-runner.mjs',
  'scripts/integrations/leetcode-service.mjs',
  'scripts/lib/http-compression.mjs',
  'scripts/lib/note-timing.mjs',
  'scripts/content/link-rename-operations.mjs',
  'scripts/content/link-titles.mjs',
  'scripts/content/note-deltas.mjs',
  'scripts/content/note-export.mjs',
  'scripts/content/note-history.mjs',
  'scripts/content/note-paths.mjs',
  'scripts/content/note-references.mjs',
  'scripts/notes-auth.mjs',
  'scripts/notes-listen.mjs',
  'scripts/integrations/notion-importer.mjs',
  'scripts/content/page-backlinks.mjs',
  'scripts/content/page-index.mjs',
  'scripts/content/page-position.mjs',
  'scripts/process-group.mjs',
  'scripts/publish/publication-lock.mjs',
  'scripts/publish/publication-store.mjs',
  'scripts/publish/series.mjs',
  'scripts/content/reliable-note-save.mjs',
  'scripts/repo-access.mjs',
  'scripts/content/task-toggle.mjs',
  'scripts/content/trash-operations.mjs',
  'scripts/content/trash-recovery.mjs',
  'scripts/content/trash-review.mjs',
  'scripts/integrations/twitter-service.mjs',
  'scripts/content/unlinked-mentions.mjs',
  'scripts/content/video-transcode.mjs',
  'scripts/workspace/workspace-api.mjs',
  'scripts/workspace/workspace-backup.mjs',
  'scripts/workspace/backup-schedule.mjs',
  'scripts/workspace/diary-night.mjs',
  'scripts/ai/diary-chat.mjs',
  'scripts/ai/companion.mjs',
  'scripts/ai/companion-tts.mjs',
  'scripts/api/companion-routes.mjs',
  'scripts/workspace/workspace-blueprints.mjs',
  'scripts/workspace/workspace-content-store.mjs',
  'scripts/workspace/workspace-git-commits.mjs',
  'scripts/workspace/workspace-git-pull-preview.mjs',
  'scripts/workspace/workspace-git-pull-verify.mjs',
  'scripts/workspace/workspace-git-remote-fetch.mjs',
  'scripts/workspace/workspace-git-remote-plans.mjs',
  'scripts/workspace/workspace-git-remote-push.mjs',
  'scripts/workspace/workspace-git-remote.mjs',
  'scripts/workspace/workspace-git.mjs',
  'scripts/workspace/workspace-paths.mjs',
  'scripts/workspace/workspace-presence.mjs',
  'scripts/workspace/workspace-registry.mjs',
  'scripts/workspace/workspace-transition.mjs',
  'scripts/workspace/workspace-watcher.mjs',
  'scripts/workspace/writer-lock.mjs',
];

const PRAGMA = /^(#![^\n]*\n)?\/\/ @ts-check\n/;

/**
 * The list problems for the runtime modules of a program: a module that is
 * not listed, a listed module that is missing, unreachable or unmarked.
 *
 * @param {string[]} runtime the program's `.mjs` files under `scripts/`
 * @param {string[]} listed
 * @param {(file: string) => string} readText throws when the file is missing
 * @returns {string[]}
 */
export function listProblems(runtime, listed, readText) {
  /** @type {string[]} */
  const problems = [];
  const known = new Set(listed);
  const reached = new Set(runtime);
  for (const file of runtime)
    if (!known.has(file))
      problems.push(
        `${file}: runtime module not listed in COVERED (scripts/typecheck-scripts.mjs)`
      );
  for (const file of listed) {
    let text;
    try {
      text = readText(file);
    } catch {
      problems.push(`${file}: listed but missing`);
      continue;
    }
    if (!reached.has(file))
      problems.push(`${file}: listed but not imported from the entry points`);
    if (!PRAGMA.test(text))
      problems.push(`${file}: does not start with // @ts-check`);
  }
  return problems;
}

/**
 * Builds the program and returns the problems: list mismatches first, then
 * type errors, as printable text.
 *
 * @returns {{ problems: string[], covered: number }}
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
  const runtime = program
    .getSourceFiles()
    .map((file) => path.relative(repo, file.fileName).split(path.sep).join('/'))
    .filter((file) => /^scripts\/.*\.mjs$/.test(file));
  const problems = listProblems(runtime, COVERED, (file) =>
    readFileSync(path.join(repo, file), 'utf8')
  );
  const diagnostics = ts.getPreEmitDiagnostics(program);
  if (diagnostics.length)
    problems.push(
      ts.formatDiagnostics(diagnostics, {
        getCanonicalFileName: (name) => name,
        getCurrentDirectory: () => repo,
        getNewLine: () => '\n',
      })
    );
  return { problems, covered: COVERED.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { problems, covered } = typecheckScripts();
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exitCode = 1;
  } else console.log(`scripts type check passed: ${covered} modules checked`);
}
