# Agent Guidelines for This Project

## Overview

This is an **Astro blog** project - a static site generator using Astro framework with TypeScript, MDX content collections, org-mode support, and minimal styling.

## Build Commands

| Command | Action |
|---------|--------|
| `npm run dev` | Start local dev server at `localhost:4321` |
| `npm run dev:search` | Build pagefind index, then start dev server (search requires pre-built index) |
| `npm run build` | Build production site to `./dist/` |
| `npm run preview` | Preview build locally before deploying |
| `npm run astro <cmd` | Run Astro CLI commands (e.g., `astro add`, `astro check`) |
| `npm run lint` | Run Biome linting |
| `npm run lint:fix` | Auto-fix lint issues |
| `npm run format` | Format code with Biome |

> **Note:** Pagefind search requires a pre-built index. Run `npm run build` first, or use `npm run dev:search` to build and start dev server in one command.

---

## RTK (Rust Token Killer)

This project uses **RTK** for token-optimized CLI operations (60-90% savings on dev operations).

### Usage

RTK is installed globally via Homebrew. Commands are automatically rewritten through the `openrtk` plugin - no manual prefixing needed.

**Just run commands normally:**
```bash
git status        # Automatically becomes: rtk git status
npm run build     # Automatically becomes: rtk npm run build
```

### Meta Commands (use rtk directly)

| Command | Action |
|---------|--------|
| `rtk gain` | Show token savings analytics |
| `rtk gain --history` | Show command usage history with savings |
| `rtk discover` | Analyze history for missed optimization opportunities |
| `rtk proxy <cmd>` | Execute raw command without filtering (for debugging) |

### When to Disable

Use `rtk proxy <cmd>` when you need raw output without compression, such as:
- Debugging command output issues
- Running commands that don't work well with RTK filtering
- Testing or development of RTK itself

---

### Running a Single Test

**No test framework is currently configured.** To add testing: `npx astro add vitest` or `npx astro add playwright`

### Type Checking

Run `npx astro check` to type-check the entire project.

---

## Code Style Guidelines

### Commit Messages

This project uses **Conventional Commits**. Format:

```
<type>(<scope>): <description>

[optional body]
[optional footer]
```

Types: `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`

Example: `feat(org): add convertOrgToMdx support`

---

## Code Style Guidelines

### File Organization

```
src/
├── components/     # Reusable UI components (.astro files)
├── content/      # Content collections (blog posts in blog/)
├── layouts/      # Page layouts
├── pages/        # File-based routing
├── styles/      # Global CSS
├── assets/      # Images, fonts, etc.
└── consts.ts    # Global constants

astro/
├── mdx/          # Custom MDX integration for Astro
│   └── src/
│       ├── integration.ts  # Astro integration with getRenderModule
│       ├── vite-plugin.ts  # Vite plugin for MDX compilation
│       └── server.ts       # Server-side JSX renderer
└── org/          # Custom org-mode integration
    └── src/
        ├── core/           # Org→MDX conversion library
        ├── index.ts        # Astro integration entry point
        └── toolbar-app.ts  # Dev toolbar extension
```

### Org-Mode Rendering Pipeline

Org-mode files (`.org`) are rendered via the following pipeline:

1. **Conversion**: `astro/org/src/core/` converts org-mode to MDX using `uniorg-parse` → `uniorg-rehype` → `rehype-remark` → `remark-stringify`
2. **Compilation**: The generated MDX is compiled to JSX using `@mdx-js/mdx` with the same plugins as `.mdx` files
3. **Rendering**: `astro/mdx/src/server.ts` renders the JSX to HTML

Both `astro/mdx` and `astro/org` integrations use `getRenderModule` for deferred rendering, enabling proper dev mode support.

### TypeScript Conventions

Uses **strict TypeScript** via `astro/tsconfigs/strict` with `strictNullChecks`. Prefer `type` over `interface`, use optional chaining (`?.`) and nullish coalescing (`??`).

### Astro Component Guidelines

**Frontmatter**: Import statements at top, define `Props` interface:

```astro
---
import type { ImageMetadata } from 'astro';

interface Props {
  title: string;
  description: string;
  image?: ImageMetadata;
}

const { title, description, image } = Astro.props;
---
```

**Template**: Use `class` (not `className`), prefer `aria-*` attributes for accessibility.

### Content Collections

Define schemas in `src/content.config.ts`. Supports `.md`, `.mdx`, and `.org` files:

```typescript
const blog = defineCollection({
  loader: glob({ base: './src/content/blog', pattern: '**/*.{md,mdx,org}' }),
  schema: ({ image }) =>
    z.object({
      title: z.string().optional(),
      description: z.string().optional(),
      date: z.coerce.date().optional(),
      heroImage: image().optional(),
    }),
});
```

### Import Order

1. External libraries (`astro:`, `@astrojs/`)
2. Internal imports (relative paths)
3. Type imports (`import type`)

### Naming Conventions

- **Components**: PascalCase (`BaseHead.astro`)
- **Files**: kebab-case, PascalCase for components
- **Constants**: SCREAMING_SCREAM for config, camelCase for exports

### CSS Guidelines

Global styles in `src/styles/global.css`. Use CSS custom properties, keep styles minimal.

### Error Handling

Use try/catch for async operations, provide fallback values for optional props.

---

## Dependencies

Core dependencies: `astro`, `@astrojs/sitemap`, `@astrojs/rss`, `sharp`, `uniorg-parse`, `uniorg-rehype`, `rehype-remark`, `remark-stringify`, `@mdx-js/mdx`

---

## Common Tasks

### Adding a new blog post

**Markdown/MDX** (`src/content/blog/post.md`):
```markdown
---
title: 'Post Title'
description: 'Post description'
date: '2024-01-01'
---
```

**Org-mode** (`src/content/blog/post.org`):
```org
#+TITLE: Post Title
#+DESCRIPTION: Post description
#+DATE: 2024-01-01
#+STARTUP: content
* My Post Content
```

---

## VSCode Extensions

See `.vscode/extensions.json` for recommended extensions.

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
