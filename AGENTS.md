# AGENTS.md — Dawn Blog Contributor Rules

> Read this before touching any file. These rules describe the architecture as it
> **should be built going forward**, not necessarily what every old file already does.
> When in doubt, follow the rules here rather than copying an older file.
>
> **Detailed domain rules live in `docs/agents/`.** Always read the relevant doc from the
> [Routing Table](#detailed-rules--routing-table) before editing files in that area.
> For authoritative track/module/lesson counts and IDs, always check `src/data/curriculum.ts`
> and `src/data/scenes/index.ts`.

---

## Detailed Rules — Routing Table

| Area / Task | Required Reading | Included Sections |
|---|---|---|
| Creating files/folders, refactoring structure, locating key files | [`docs/agents/architecture.md`](docs/agents/architecture.md) | §3, §12, §16, §23, §24 |
| `.astro` / `.tsx` components, CSS/theme tokens, layouts, typography, TS | [`docs/agents/astro-and-ui.md`](docs/agents/astro-and-ui.md) | §2, §5, §6, §7, §9, §13, §14, §21, §28, §30, §32 |
| Isometric Simulator scenes (`src/data/scenes/**`), engine (`src/lib/simulator/**`), `/lab/*` | [`docs/agents/simulator.md`](docs/agents/simulator.md) | §8, §29 |
| MDX blog posts, API routes (`/api/*`), env vars, auto-gen files, `public/` | [`docs/agents/content-and-backend.md`](docs/agents/content-and-backend.md) | §10, §11, §17, §18, §19, §20, §22 |
| Past audits, completed migrations, `.gitignore` history (reference only) | [`docs/agents/migration-history.md`](docs/agents/migration-history.md) | §15, §25, §26 |

---

## 1. Stack at a Glance

| Layer | Tech |
|---|---|
| Framework | Astro 7 (SSG + SSR API routes via Vercel adapter) |
| UI interactivity | React 19 — islands only, not the default |
| Styling | Tailwind CSS v4 (Vite plugin) + CSS custom properties |
| Language | TypeScript strict throughout — no `any` without a comment |
| Deployment | Vercel |

---

## 27. Development Commands

```bash
npm run dev          # start dev server at localhost:4321
npm run build        # full production build (see below)
npm run preview      # preview the built output locally
npm run sync:notion  # pull now.json + timeline.json from Notion
npm run check:db     # verify Prisma DB connection
```

### `npm run build` does more than `astro build`

The build command runs these steps in order:

```
prisma generate              ← regenerate Prisma client types
build-stats.mjs              ← write src/build-stats.json
build-site-stats.mjs         ← snapshot Umami/DB stats → src/data/site-stats.json
build-og.mjs                 ← generate public/og/*.png for each post
build-books.mjs              ← pull books data, write src/data/books.json
sync-notion.mjs              ← pull now + timeline from Notion
astro build                  ← compile the actual site
```

**Do not run `astro build` directly** — you will ship stale OG images, missing
book data, and outdated stats. Always use `npm run build`.

**On Vercel**, the build command is `npm run build`. The Notion and Prisma env vars
must be set in the Vercel dashboard for the sync steps to succeed.

---

## 4. Import Alias

The alias `@/*` resolves to `./src/*`. **Always use it.** Never use relative paths
more than one level up.

```ts
// ✅
import BaseLayout from '@/layouts/BaseLayout.astro';
import { SITE } from '@/lib/site';
import { LABS } from '@/data/labs';
import type { LabEntry } from '@/types/index';

// ❌
import BaseLayout from '../../layouts/BaseLayout.astro';
import data from '../../projectsData.json';
```

---

## 0. Before You Write a Single Line of Code

**Every task starts with a written plan. No exceptions.**

### Step 1 — Write the task list first

Before touching any file, write out every step you will take as a numbered list.
Be specific: name the files, the operations, and the expected outcome of each step.

```
Task: Move shell components to src/components/shell/

Plan:
1. Create src/components/shell/ directory
2. Move SidebarExplorer.astro → src/components/shell/SidebarExplorer.astro
3. Move TabBar.astro → src/components/shell/TabBar.astro
4. Move Rail.astro → src/components/shell/Rail.astro
5. Move TerminalFooter.astro → src/components/shell/TerminalFooter.astro
6. Move Breadcrumb.astro → src/components/shell/Breadcrumb.astro
7. Move CommandPalette.tsx → src/components/shell/CommandPalette.tsx
8. Move ExplorerFileIcon.astro → src/components/shell/ExplorerFileIcon.astro
9. Update import in BaseLayout.astro (7 imports)
10. Search for any other files importing from old paths — fix all
11. Run npm run dev — verify no import errors
```

### Step 2 — Follow the list, in order, completely

- Do **not** skip steps
- Do **not** do extra things not on the list
- Do **not** refactor unrelated code you happen to notice
- Do **not** add features beyond what was asked

If you discover mid-task that something else needs fixing, **add it to a separate
list** for the next task. Do not context-switch.

### Step 3 — Mark each step done as you complete it

Check off each item as you finish it. If a step fails or is blocked, stop and
report — do not silently skip it and continue.

### Step 4 — Verify before declaring done

After the last step, run `npm run dev` and confirm the site loads without errors.
Only then mark the task complete.

---

**Why this rule exists:** AI agents tend to drift — they spot unrelated issues,
"fix" things that weren't asked, leave half-done work, or do extra cleanup that
breaks something else. A written plan prevents this. If the plan doesn't cover
something, the agent stops and asks rather than improvising.

---

## 31. What Not to Do

| ❌ Don't | ✅ Do instead |
|---|---|
| Add lab-specific CSS to `global.css` | Create `src/styles/lab-<name>.css`, scope under a root class |
| Hardcode color hex values in components | Use `var(--bg)`, `var(--fg)`, `var(--accent)`, etc. |
| Use `dark:text-gray-300` Tailwind dark prefix when a CSS token exists | Use `text-(--fg-dim)` |
| Use `.jsx` or `.js` for any component | Always `.astro` or `.tsx` |
| Use `any` without a comment | Type everything; explain when truly impossible |
| Import `src/lib/runtime/*` from client components | Import runtime code only in API routes and `.astro` frontmatter |
| Write long `<script>` blocks inline in `.astro` | Extract to `src/scripts/` |
| Create new files at the project root | Put app code in `src/`, content in `data/` |
| Define a CSS token in only one theme block | Always define in both `:root` and the dark block |
| Use relative imports more than one level up | Always use `@/` alias |
| Invent off-brand gradients on subpages or `animate-pulse` on static badges | Use the unified Dawn Ruby→Amber `<h1>` gradient (with `dark:` stops) and reserve animation for genuine realtime states |
| Use viewport breakpoints (`md:grid-cols-3`) inside narrow `.studio-main` or undefined `xs:` | Use `@container` queries and defined Tailwind v4 breakpoints only |
| Nest scrollable boxes (`h-[540px] overflow-y-auto`) inside `.studio-content` | Let `.studio-content` handle vertical scrolling naturally |
| Draw fake macOS/Windows window chrome inside cards or mix shadow styles | Stick to one flat Studio card/button language (except scoped pixel arcade pages) |
| Hide TOC/Reactions on `< lg` or use `:hover`-only chart tooltips | Provide mobile/keyboard equivalents for all interactive features |
| Attach unguarded `window`/`document` listeners inside `astro:page-load` | Clean up on `astro:before-swap` or guard with `dataset.bound` |
| Place `<link rel="stylesheet">` in `<body>` or duplicate breadcrumb bars | Inject stylesheets in `<head>` slot and register routes in `Breadcrumb.astro` |
| Run `git add -A` or commit Notion/Goodreads generated files (`data/blog/*.mdx`, `public/static/images/blog/`, `src/data/books.json`) locally | Stage only the exact files belonging to the task, list them before committing, and leave generated content to `.github/workflows/fetch-notion.yml` |

### Local Git Guardrail

This repo ships a versioned pre-commit hook at `.githooks/pre-commit` that blocks accidental local commits touching `data/blog/`, `public/static/images/blog/`, or `src/data/books.json`.

```bash
git config core.hooksPath .githooks   # enable once per clone
```

`.github/workflows/fetch-notion.yml` sets `ALLOW_NOTION_COMMIT=1` and stages only those explicit paths. If you ever need to commit generated content manually on purpose, pass `ALLOW_NOTION_COMMIT=1 git commit ...`.
