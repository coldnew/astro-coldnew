# Agent Guidelines

This is an Astro 7 static blog and local notebook workspace using TypeScript, React and MDX.

## Commands

Always explicitly prefix every CLI operation with `rtk` (`rtk proxy` for raw tools).

- `rtk npm run dev`: blog preview (Astro dev; it takes the next free port when the notes server holds 4321).
- `rtk npm run build`: static production output in dist, including Pagefind.
- `rtk npm run test:run`: Vitest checks.
- `rtk npm run test:fast`: Vitest without the slow Git integration files, for quick feedback; run `test:run` before handing back.
- `rtk npm run lint`: Biome checks.
- `rtk proxy npx astro check`: Astro type checks. (`rtk npx …` is rewritten into an npm command, so other npx tools also need `rtk proxy npx`.)
- `rtk npm run preview`: preview production output.

## Content and architecture

MDX is the primary document format; existing Markdown remains readable. Org-mode is legacy code and is outside active support. Do not add Org converters, integrations or round-trip editing.

- `src/components/cms`: React notes workspace, built to `dist-notes` (`rtk npm run notes:build`) and served by `scripts/notes-server.ts`.
- `scripts/cms-dev-server.mjs`: filesystem API for `astro dev` only.
- `scripts/` keeps entry points at its top level (`notes-server.ts`, `export-blog.mjs`, `deploy.sh`, `mcp-server.mjs`); server code lives in `ai/`, `content/`, `finance/`, `integrations/`, `publish/` and `workspace/`, routes in `api/`, browser checks in `verify/`.
- `workspace/pages`: notes as MDX with colocated attachments (private data, not in this repo).
- `workspace/publications/blog`: published snapshots; `scripts/export-blog.mjs` turns them into `.generated/content/blog`, which the blog collection reads.
- `src/content.config.ts`: collection schema.
- `astro/mdx`: shared compilation and rendering.
- `src/pages`: public static routes.
- `docs/architecture.md`: data flow, folder roles and how to add a block, card, API route or check.
- `docs/tasks.md`: implementation checklist and validation record. It is over 900 KB: never read it whole; find entries with `rg` or `tail`, and append new ones.

Files are the source of truth. Preserve unknown frontmatter and unsupported MDX. New documents are private by default. Saving locally, selecting public visibility and deploying are separate actions. Keep existing public URLs stable.

## Style

Use strict TypeScript, prefer `type`, optional chaining and nullish coalescing. PascalCase components, kebab-case modules, minimal CSS using custom properties. Use accessible labels and semantic HTML. Commit each small completed task separately using Conventional Commits.

Blog prose is Traditional Chinese (zh-TW), technical and approachable. Use MDX frontmatter (title, description, date, tags, published), Markdown headings, fenced code blocks and `{/* more */}` for excerpts. Use backticks for inline code and Markdown links.

## Task completion

- After each task, record a release decision (none, patch, minor or major) with its reason in `docs/tasks.md`, and add user-facing changes to `CHANGELOG.md` under `Unreleased`. Rules are in `docs/release-plan.md`. Never create or push tags, or deploy, unless asked.
- Before handing back, restart the notes server as in `docs/notes-https.md` (HTTPS 443 plus `NOTES_ALSO_HTTP_PORT=4321`, `--max-old-space-size=384 --max-semi-space-size=4`, same workspace, keep `NOTES_ALLOW_FROM`; never loopback-only or 4321 alone). Rebuild notes with Node 24 first if runtime or UI inputs changed. Stop only the verified notes-server process, never during a deploy, and leave the new one running.
- Check `/app` and `/api/workspace/pages` on loopback and on the Tailscale URL (`100.126.116.103`) (a 401 there is the login page and counts as reachable). Report any blocker instead of claiming success.

## Browser checks

- First looks (see a change, reproduce a UI bug): use `agent-browser` (`agent-browser skills get core` once for usage), with `snapshot -i` over screenshots, not ad-hoc Playwright, HTML dumps or browser MCP tools.
- The Playwright `verify:*` scripts are the regression gates: run the ones covering your change before handing back, locally with `TEST_BROWSER=chromium`. Firefox runs too (`TEST_BROWSER=firefox`), but only outside the command sandbox; CI runs both.
