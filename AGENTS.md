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
- `workspace/pages`: notes as MDX with colocated attachments (private data, not in this repo).
- `workspace/publications/blog`: published snapshots; `scripts/export-blog.mjs` turns them into `.generated/content/blog`, which the blog collection reads.
- `src/content.config.ts`: collection schema.
- `astro/mdx`: shared compilation and rendering.
- `src/pages`: public static routes.
- `docs/tasks.md`: implementation checklist and validation record. It is over 900 KB: never read it whole; find entries with `rg` or `tail`, and append new ones.

Files are the source of truth. Preserve unknown frontmatter and unsupported MDX. New documents are private by default. Saving locally, selecting public visibility and deploying are separate actions. Keep existing public URLs stable.

## Style

Use strict TypeScript, prefer `type`, optional chaining and nullish coalescing. PascalCase components, kebab-case modules, minimal CSS using custom properties. Use accessible labels and semantic HTML. Commit each small completed task separately using Conventional Commits.

Blog prose is Traditional Chinese (zh-TW), technical and approachable. Use MDX frontmatter (title, description, date, tags, published), Markdown headings, fenced code blocks and `{/* more */}` for excerpts. Use backticks for inline code and Markdown links.

## Task completion

- After every completed task, assess whether it warrants a new release tag. Record the decision and reason in `docs/tasks.md`: no release, patch, minor, or major (a breaking change, now that versions are past 1.0). Update `CHANGELOG.md` under `Unreleased` for completed user-facing changes; documentation-only planning normally does not warrant a tag.
- Follow `docs/release-plan.md`. Released versions are annotated tags (`git tag --sort=-v:refname` for the latest); between releases, record pending work under `Unreleased` instead of tagging. A completed task does not automatically mean one tag per task. Release preparation, pushing tags and public deployment remain distinct actions.
- Before handing a completed task back, restart the local notes server and verify `/app` and `/api/workspace/pages` return successfully. If notes runtime or bundled UI inputs changed, rebuild notes with Node 24 before restarting. Preserve the server's workspace and transport settings, stop only the verified notes-server process, and leave the replacement running after the turn. Record any actual blocker instead of claiming a successful restart.
- The user edits through ZeroTier, mostly from the iPhone PWA over HTTPS: start notes as in `docs/notes-https.md` (HTTPS on `--host 0.0.0.0 --port 443` with the TLS cert, `NOTES_ALSO_HTTP_PORT=4321` for HTTP, `--max-old-space-size=384`) and `NOTES_ALLOW_FROM` containing the confirmed ZeroTier/client network ranges. Restarting on 4321 alone drops HTTPS. Verify the ZeroTier interface URL as well as loopback (a 401 there is the password login and counts as reachable); do not silently restart with loopback-only access or remove the client allowlist.

## Browser checks

To keep token use low, the default way to look at a page is `agent-browser` (run `agent-browser skills get core` once for usage), not ad-hoc Playwright scripts, page HTML dumps or browser MCP tools.

- Use it to see a change working, reproduce a UI bug or check a page renders: `open <url>`, then `snapshot -i` (interactive elements with `@e` refs), act through refs, check `errors`, and `close` when done.
- Take a `screenshot` only when the layout or visuals are the point. Prefer `snapshot -i` or `get text` over full snapshots.
- The Playwright `verify:*` scripts stay the regression gates for deploys and CI. Run the ones covering what you changed before handing back; don't use them as a first look.
- Playwright's Firefox cannot start on this Mac, so run local `verify:*` scripts with `TEST_BROWSER=chromium`; GitHub CI still runs Firefox.
