# Agent Guidelines

This is an Astro 6 static blog and local notebook workspace using TypeScript, React and MDX.

## Commands

Always explicitly prefix every CLI operation with `rtk` (`rtk proxy` for raw tools).

- `rtk npm run dev`: local workspace and blog preview on port 4321.
- `rtk npm run build`: static production output in dist, including Pagefind.
- `rtk npm run test:run`: Vitest checks.
- `rtk npm run lint`: Biome checks.
- `rtk npx astro check`: Astro type checks.
- `rtk npm run preview`: preview production output.

## Content and architecture

MDX is the primary document format; existing Markdown remains readable. Org-mode is legacy code and is outside active support. Do not add Org converters, integrations or round-trip editing.

- `src/components/cms`: dev-only React notebook workspace.
- `scripts/cms-dev-server.mjs`: dev-only filesystem API.
- `src/content/blog`: MDX documents and colocated assets.
- `src/content.config.ts`: collection schema.
- `astro/mdx`: shared compilation and rendering.
- `src/pages`: public static routes.
- `docs/tasks.md`: implementation checklist and validation record.

Files are the source of truth. Preserve unknown frontmatter and unsupported MDX. New documents are private by default. Saving locally, selecting public visibility and deploying are separate actions. Keep existing public URLs stable.

## Style

Use strict TypeScript, prefer `type`, optional chaining and nullish coalescing. PascalCase components, kebab-case modules, minimal CSS using custom properties. Use accessible labels and semantic HTML. Commit each small completed task separately using Conventional Commits.

Blog prose is Traditional Chinese (zh-TW), technical and approachable. Use MDX frontmatter (title, description, date, tags, published), Markdown headings, fenced code blocks and `{/* more */}` for excerpts. Use backticks for inline code and Markdown links.

<!-- gitnexus:start -->
# GitNexus MCP

This project is indexed by GitNexus as **blog** (12093 symbols, 31814 relationships, 300 execution flows).

## Always Start Here

1. **Read `gitnexus://repo/{name}/context`** — codebase overview + check index freshness
2. **Match your task to a skill below** and **read that skill file**
3. **Follow the skill's workflow and checklist**

> If step 1 warns the index is stale, run `npx gitnexus analyze` in the terminal first.

## Skills

| Task | Read this skill file |
|------|---------------------|
| Understand architecture / "How does X work?" | `.claude/skills/gitnexus/gitnexus-exploring/SKILL.md` |
| Blast radius / "What breaks if I change X?" | `.claude/skills/gitnexus/gitnexus-impact-analysis/SKILL.md` |
| Trace bugs / "Why is X failing?" | `.claude/skills/gitnexus/gitnexus-debugging/SKILL.md` |
| Rename / extract / split / refactor | `.claude/skills/gitnexus/gitnexus-refactoring/SKILL.md` |
| Tools, resources, schema reference | `.claude/skills/gitnexus/gitnexus-guide/SKILL.md` |
| Index, status, clean, wiki CLI commands | `.claude/skills/gitnexus/gitnexus-cli/SKILL.md` |

<!-- gitnexus:end -->
