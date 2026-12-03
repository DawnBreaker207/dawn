# Architecture, Directory Layout & Feature Grouping

> Split from [AGENTS.md](../../AGENTS.md). Read this when creating new files/folders, refactoring structure, or locating key files.

---

## 3. Directory Layout & Functional Architecture

### Functional Separation Principle
Every directory in this project has **exactly one functional responsibility**.
Mixing data with logic, server with client, or build scripts with browser modules is strictly forbidden.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ 1. DATA & CONTENT LAYER       → data/ (MDX posts), src/data/ (JSON, scenes) │
│ 2. CORE ENGINES & LOGIC LAYER → src/lib/ (Engine algorithms, server runtime)│
│ 3. UI COMPONENTS LAYER        → src/components/ (Shell, widgets, labs, UI)  │
│ 4. BROWSER RUNTIME SCRIPTS    → src/scripts/ (Client-side TS for browser)   │
│ 5. BUILD & AUTOMATION LAYER   → scripts/ (Node.js CLI build & sync tools)   │
│ 6. ROUTING & API LAYER        → src/pages/ (SSG pages & SSR API endpoints)  │
│ 7. CONTRACTS & STYLING LAYER  → src/types/ (Strict types), src/styles/ (CSS) │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

### What is the Isometric Simulator?
> The **Interactive Isometric 2.5D Architecture Simulation Engine** used across all architecture, system design, cloud, and runtime labs.  
> It renders interactive system design architectures (servers, balancers, databases, queues, animated packet flows, real-time metrics, step timelines, and guide rails).  
>
> **CRITICAL ARCHITECTURAL RULE — DATA VS ENGINE:**  
> - **Engine Logic (`src/lib/simulator/`):** Pure TypeScript — `stage/` (StageEngine: step transitions, camera, packets, gestures, label layout) and `draw/` (SVG entity renderers), plus `scene-builders.ts` (entity factories used by scenes). **Zero scene content is allowed here.**
> - **Scene Data (`src/data/scenes/`):** The 142 simulation scene definitions (registered in `src/data/scenes/index.ts`) (`aws-vpc.ts`, `sql-engine.ts`, `consistent-hashing.ts`...). These files define layout coordinates, packet flow paths, step texts, and metric states — **they are DATA, not engine code**, and must reside in `src/data/scenes/`.

---

### Master Directory Layout

```
├── data/                               ← [LAYER 1A: ASTRO CONTENT COLLECTIONS ONLY]
│   ├── blog/                           ← Blog posts as .mdx files (Astro loader: base './data/blog')
│   └── authors/                        ← Author profiles as .mdx files
│
├── scripts/                            ← [LAYER 5: BUILD & CI AUTOMATION (Node.js CLI only)]
│   ├── sync-notion.mjs                 ← Syncs blog posts from Notion API
│   ├── build-og.mjs                    ← Generates OpenGraph card images
│   ├── build-books.mjs                 ← Fetches and updates Goodreads data
│   ├── build-stats.mjs                 ← Generates site statistics
│   ├── sync-now.mjs                    ← Syncs now page status
│   └── token-burn.mjs                  ← LLM token usage calculation
│
├── src/
│   ├── data/                           ← [LAYER 1B: STATIC APPLICATION & SIMULATION DATA]
│   │   ├── scenes/                     ← 142 Simulator scene graphs (index.ts = ALL_SCENES registry)
│   │   │   ├── angular/                ← 14 Angular architecture & reactive signal DAG scenes
│   │   │   ├── architecture/           ← batch-stream.ts, microservices.ts, sagas.ts
│   │   │   ├── cloud/                  ← aws-vpc.ts, aws-ha.ts, k8s-*.ts, docker-*.ts
│   │   │   ├── communication/          ← kafka-*.ts, rabbitmq-*.ts, pubsub.ts, queues.ts
│   │   │   ├── design/                 ← hld-lld.ts, design-url-shortener.ts, design-chat.ts
│   │   │   ├── devops/                 ← 7 DevOps culture, CI/CD runners, GitOps, DORA, testing & deployments (devops-core/, devops-delivery/, shipping/)
│   │   │   ├── git/                    ← 14 Git zones, DAG objects, worktrees & diff3 scenes
│   │   │   ├── network/                ← request-lifecycle.ts, tcp-internals.ts, tls-handshake.ts
│   │   │   ├── reliability/            ← observability.ts, rate-limiting.ts, timeouts-retries.ts
│   │   │   ├── scaling/                ← caching.ts, cdn.ts, load-balancing.ts, stateless.ts
│   │   │   ├── security/               ← authentication.ts, authorization.ts, encryption.ts
│   │   │   ├── storage/                ← sql-engine.ts, redis-*.ts, sharding.ts, consensus.ts
│   │   │   └── specialized/            ← 21 Java Runtime & Spring Enterprise scenes (java-*.ts)
│   │   ├── curriculum.ts               ← Curriculum metadata: 10 canonical tracks, 15 modules, 104 lesson IDs & titles
│   │   ├── labs.ts                     ← Directory list of playable labs
│   │   ├── projectsData.json           ← Portfolio projects list
│   │   ├── books.json                  ← Reading list data
│   │   ├── timeline.json               ← Career & personal timeline milestones
│   │   └── now.json                    ← Current activity status
│   │
│   ├── lib/                            ← [LAYER 2: CORE ENGINES & LOGIC (Pure Code — No Data)]
│   │   ├── simulator/                  ← Isometric simulation engine (pure TS, fully typed)
│   │   │   ├── stage/                  ← StageEngine: engine.ts (transitions, frame loop), camera.ts, layout.ts,
│   │   │   │                              labels.ts, packets.ts, gestures.ts, motion.ts, geometry.ts, text.ts, color.ts
│   │   │   ├── draw/                   ← SVG drawing: entities/ (block, db, device, zone, queue, panel, ring…),
│   │   │   │                              prism.ts, pills.ts, paths.ts, iso.ts, defs.ts, palette.ts, icons.ts
│   │   │   ├── scene-builders.ts       ← Scene entity factory functions (makeBlock, makeDb, makeBalancer)
│   │   │   ├── chapter-kinds.ts        ← Step chapter badges shown by the workbench
│   │   │   └── types.ts                ← Lesson / step types
│   │   ├── runtime/                    ← Server-only code (DB, Prisma, GitHub API, LLM tokens — NEVER import in client)
│   │   ├── utils/                      ← Pure shared utility functions (blog parsing, slugify, date formatting)
│   │   ├── site.ts & nav.ts            ← Global site config & navigation links
│   │   └── api-cache.ts & ttl-cache.ts ← In-memory API caching layers
│   │
│   ├── components/                     ← [LAYER 3: UI COMPONENT LIBRARY]
│   │   ├── shell/                      ← Studio layout chrome (SidebarExplorer, TabBar, Rail, Breadcrumb, TerminalFooter)
│   │   ├── widget/                     ← Live runtime widgets (BlogStats, TokenBurnRail, GitActivity, CommitGraph)
│   │   ├── lab/                        ← Interactive lab UI components
│   │   │   └── architecture/           ← Simulator Workbench chrome (SimulationWorkbench.astro, SceneRenderer.tsx, ChapterPicker)
│   │   ├── blog/                       ← Blog post layouts, cards, and reading UI
│   │   ├── home/                       ← Homepage-specific showcase components
│   │   ├── about/                      ← About page bio, timeline, and tech stack items
│   │   ├── ui/                         ← Generic design primitives (Button, Link, Tag, ThemeToggle, Toast)
│   │   ├── profile/                    ← Author profile cards
│   │   └── project/                    ← Project cards and showcases
│   │
│   ├── layouts/                        ← Top-level page wrappers
│   │   ├── BaseLayout.astro            ← Global studio layout shell (sidebar + tabbar + rail + terminal)
│   │   ├── ArchitectureLabLayout.astro ← Standard reusable full-bleed layout for all Simulator & Engine labs
│   │   ├── PostLayout.astro            ← Long-form blog reading layout (TOC, header, tags, giscus)
│   │   └── ListLayout.astro            ← Post and topic listing layout
│   │
│   ├── pages/                          ← [LAYER 6: ROUTING & API ENDPOINTS]
│   │   ├── index.astro                 ← Homepage (/)
│   │   ├── about.astro, now.astro...   ← Static content pages
│   │   ├── blog/                       ← Blog index & dynamic [...slug].astro
│   │   ├── lab/                        ← Lab pages: /lab/architecture, /lab/system-design, /lab/sql, /lab/java, /lab/[lesson]
│   │   └── api/                        ← SSR API routes (/api/token-burn.json, etc. — strictly SSR, no markup)
│   │
│   ├── scripts/                        ← [LAYER 4: BROWSER CLIENT MODULES (Bundled by Astro)]
│   │   ├── app-shell.ts                ← Studio layout tabs, sidebar toggling, keyboard shortcuts
│   │   ├── extras.ts                   ← Terminal modal REPL, copy-to-clipboard, theme bridge
│   │   ├── weather.ts                  ← Atmospheric canvas overlay (rain, snow, storm effects)
│   │   └── lab/                        ← Interactive client-side algorithms (pathfinding, spider)
│   │
│   ├── styles/                         ← [LAYER 7A: CSS ARCHITECTURE & DESIGN TOKENS]
│   │   ├── theme-colors.css            ← CSS custom properties (Light & Dark tokens — single source of truth)
│   │   ├── global.css                  ← Tailwind setup + design tokens + utility classes
│   │   ├── shell.css                   ← Studio VS Code chrome styles (.studio-*, .tab-bar, .explorer-*)
│   │   └── simulation.css       ← Simulator isometric lab theme (scoped under .sim-window)
│   │
│   └── types/                          ← [LAYER 7B: STRICT TYPESCRIPT CONTRACTS]
│       ├── books.ts, server.ts...      ← Domain data contracts
│       └── giscus.ts                   ← Giscus comment widget configuration types
│
└── public/                             ← Static Assets Served Directly
    ├── static/                         ← Images, icons, avatars, favicons
    ├── assets/                         ← Fonts & active site-wide static binary assets
    └── og/                             ← Generated OpenGraph social cards
```

---

### Data Placement Matrix: Where does data belong?

| Type of Data | Destination Directory | Examples |
|---|---|---|
| **MDX Posts & Articles** | `data/blog/`, `data/authors/` | Blog posts, Author profiles |
| **Static App Data (JSON/TS)** | `src/data/` | `books.json`, `projectsData.json`, `timeline.json`, `labs.ts` |
| **Curriculum Catalog Metadata** | `src/data/curriculum.ts` | List of 6 Tracks, 11 Modules, IDs, Titles |
| **Architectural Simulation Scenes** | `src/data/scenes/<domain>/` | `aws-vpc.ts`, `sql-engine.ts`, `consistent-hashing.ts` |
| **Server Runtime State / DB** | `src/lib/runtime/` | Prisma client, GitHub API tokens |
| **Static Browser Assets** | `public/static/` | SVGs, WebP images, Favicons |

---

### Strict Anti-Patterns (Forbidden Directory Practices)

1. ❌ **NEVER store simulation scene definitions or JSON data inside `src/lib/`**:
   `src/lib/` is strictly for engine algorithms, math, and utilities. All scene graphs belong in `src/data/scenes/`.
2. ❌ **NEVER put build-time CLI scripts in `src/scripts/`**:
   `src/scripts/` is compiled by Vite and delivered to browser clients. Build-time CLI automation belongs in root `scripts/`.
3. ❌ **NEVER put browser scripts in root `scripts/`**:
   Root `scripts/` runs exclusively under Node.js CLI.
4. ❌ **NEVER put non-MDX content in root `data/`**:
   Root `data/` is strictly reserved for Astro content collection loaders (`data/blog/`, `data/authors/`). App data belongs in `src/data/`.
5. ❌ **NEVER put simulation canvas components in `src/components/widget/`**:
   `SceneRenderer.tsx` is an architecture simulation component, not a generic widget. It belongs in `src/components/lab/architecture/`.

---

## 12. Naming Conventions

| Item | Convention | Example |
|---|---|---|
| Component files | PascalCase | `PostCardGridView.astro` |
| Page files | kebab-case | `request-lifecycle.astro` |
| Script files | kebab-case | `app-shell.ts`, `token-burn-page.ts` |
| Utility/lib files | camelCase | `ttl-cache.ts`, `blog.ts` |
| Data files | kebab-case | `curriculum.ts`, `books.json` |
| Type files | camelCase (no `.type.ts` suffix) | `token-burn.ts`, `server.ts` |
| CSS class names | kebab-case | `.explorer-row`, `.sidebar-ext-toggle` |
| TypeScript interfaces | PascalCase | `LabEntry`, `SiteVersion` |
| Exported constants | SCREAMING_SNAKE | `GITHUB_USERNAME`, `LABS`, `SITE` |

---

## 16. Project Root Discipline

The project root should contain only: config files, lockfiles, and source directories.
Everything else is noise that pollutes `git status` and confuses agents.

### What belongs at root (keep)

```
astro.config.mjs     package.json     package-lock.json
tsconfig.json        vercel.json      prisma/
data/                src/             public/
scripts/             AGENTS.md        README.md   LICENSE
.claude/             .gitignore
```

### `scripts/` at root — build tools only

`scripts/` contains legitimate Node.js build and sync scripts. Keep:
```
build-books.mjs      build-og.mjs       build-stats.mjs
sync-notion.mjs      sync-now.mjs       token-burn.mjs
check-db.mjs         audit-all-diagrams.mjs   ← scene auditor, required by docs/agents/simulator.md (§8)
check-diagram-geometry.mjs               ← framing/zoom checker, required by docs/agents/simulator.md (§8)
```

One-off audit/debug scripts should be deleted after use, not committed:
```
audit-pills.cjs         inspect-real-page.cjs    spec-all-labs.cjs
register-aws-lesson.cjs  generate-system-design.mjs
```

### Root `*.log` and `*.json` artifacts — delete and gitignore

```
dev-server.log  dev-stderr.log  dev-stdout.log  dev.log
preview.log     serve.log       token-burn.dry-run.json
```

Add to `.gitignore`:
```
*.log
*.dry-run.json
```

### Root screenshot files — delete

All `*.png` files at root are development audit screenshots, not part of the app:
```
java-*.png   our-current-*.png   pills-screenshot.png
real-ref-*.png   spec-*.png   sql-*.png   system-design-en.png
test-*.png
```

### `faq/` directory — delete

Contains 3 `.md` files (`custom-mdx-component.md`, `customize-kbar-search.md`,
`deploy-with-docker.md`) that are leftover from the original Next.js template.
They are not referenced anywhere in the app.

### Other root artifacts — delete
```
real-ref-details.json    ref-real-styles.css    token-burn.dry-run.json
```

---

## 23. Key Files Reference

Each file listed here has a single owner responsibility. Do not add logic to a file
that belongs in another. When a file outgrows its responsibility, split it — do not
expand the scope.

### Config & site identity

| File | Owns | Do not add |
|---|---|---|
| `src/lib/site.ts` | `SITE` metadata, `SITE_URL`, `SITE_VERSIONS`, `tabsFor()`, `formatDate()`, `Tab` type | Nav links, lab data, CSS |
| `src/lib/nav.ts` | `headerNavLinks` array — the top navigation items | Page metadata, lab config |
| `src/lib/constants.ts` | GitHub username, repo name, host constants | Site metadata, functions |
| `src/lib/env.ts` | `env()` helper for reading env vars across Astro + Node runtimes | Business logic |
| `src/content.config.ts` | Astro content collection schemas (blog, authors) | Any runtime code |

### Data registries

| File | Owns | Do not add |
|---|---|---|
| `src/data/labs.ts` | `LABS` array — the registry of all lab pages (title, href, tag, intro) | Lab implementation logic |
| `src/data/aws-system-design.ts` | Node/step data for the AWS cloud lab visualization | Rendering logic |
| `src/data/scenes/index.ts` | `ALL_SCENES` — registry of every simulator lesson (scene data lives in `src/data/scenes/<domain>/`) | Rendering logic |
| `src/data/curriculum.ts` | Tracks, modules, lesson ids/titles, `getLessonHref()` | Scene data |
| `src/data/lab-track-pages.ts` | Lab URLs that are not `/lab/<lessonId>` (track entry pages, custom titles) | Rendering logic |
| `data/headerNavLinks.ts` | Legacy nav config (root-level, do not move — imported by old data scripts) | — |

### Utilities

| File | Owns | Do not add |
|---|---|---|
| `src/lib/utils/blog.ts` | `getPosts()`, `slugify()`, `readingMinutes()`, `Post` type | Non-blog utilities |
| `src/lib/ttl-cache.ts` | In-memory TTL cache factory for server-side caching | Persistent storage |
| `src/lib/api-cache.ts` | Wraps external API calls with TTL caching | Business logic |
| `src/lib/fetcher.ts` | Typed `fetch()` wrapper | Cache logic |
| `src/lib/feed.ts` | RSS/Atom feed generation | Blog post querying |

### Runtime (server-only — never import in components or scripts)

| File | Owns |
|---|---|
| `src/lib/runtime/github.ts` | GitHub API calls (contributions, activity) |
| `src/lib/runtime/github-day.ts` | Per-day GitHub contribution data |
| `src/lib/runtime/token-burn.ts` | Claude token usage tracking via Prisma |
| `src/lib/runtime/prisma.ts` | Prisma client singleton |
| `src/lib/runtime/hanoi-date.ts` | Current time in Hanoi timezone |
| `src/lib/runtime/llm-format.ts` | Format helpers for token/model display |

### Layouts

| File | Owns | Do not add |
|---|---|---|
| `src/layouts/BaseLayout.astro` | Root HTML shell: `<head>` meta, font imports, style imports, studio grid, `SidebarExplorer`, `TabBar`, `Rail`, `TerminalFooter`, `CommandPalette`, `ClientRouter` | Page-specific content, blog logic |
| `src/layouts/PostLayout.astro` | Blog post reading layout: TOC, meta, tags, related posts, Giscus comments | Non-blog layouts |
| `src/layouts/ListLayout.astro` | Paginated post list layout | Single-post rendering |

### Client scripts (loaded by BaseLayout, run on every page)

| File | Owns |
|---|---|
| `src/scripts/core/app-shell.ts` | Tab bar management, keyboard shortcuts (`Ctrl+K` palette, `Ctrl+B` sidebar), mobile panel toggle, `astro:page-load` re-registration |
| `src/scripts/core/dom-interactions.ts` | Theme toggle, tooltips, mobile nav, typed bios, TOC scrollspy, view counter, blog grid/list toggle |
| `src/scripts/core/extras.ts` | Keymap, help modal, link previews, easter egg detection, weather/sound loaders. Page-specific parts are lazy modules in `core/extras/` (code-block buttons, reading progress, confetti) |
| `src/scripts/core/weather.ts`, `sound.ts` | Weather canvas and keyboard sounds — loaded on demand by `extras.ts` |

The three entry scripts (`app-shell`, `dom-interactions`, `extras`) are loaded by `BaseLayout.astro` and run on every page navigation.
They must never import from lab scripts. Keep them small — if a feature is page-specific,
put it in `src/scripts/<page-name>.ts` instead.

### Styles

| File | Owns |
|---|---|
| `src/styles/theme-colors.css` | All CSS custom property tokens: `--bg`, `--fg`, `--accent`, etc. for both themes. **Single source of truth.** |
| `src/styles/global.css` | Tailwind setup, `@theme` tokens, `@keyframes`, `@layer base`, `@layer utilities` |
| `src/styles/shell.css` | Studio layout: `.studio-*`, `.explorer-*`, `.tab-bar`, `.sidebar-ext*`, command palette, tooltips |
| `src/styles/simulation.css` | Simulator isometric lab theme, scoped under `.sim-window` |
| `src/styles/twemoji.css` | Twemoji rendering |

---

## 24. Feature Grouping — When a Feature Gets Large

### Angular-style co-location: not applicable in Astro

Astro's build pipeline enforces layer separation — scripts must be reachable via
`@/scripts/`, styles via `@/styles/` or scoped `<style>`, types via `@/types/`.
You cannot put a `.ts` script inside `src/components/lab/sql/` and have Astro
load it reliably as a `<script>` module.

The closest equivalent to Angular feature modules is the **parallel-folder pattern**
already used for labs:

```
src/components/lab/sql/     ← all .astro UI components for this feature
src/scripts/lab/sql/        ← all vanilla TS for this feature
src/styles/lab-sql.css      ← all feature-specific CSS (when volume justifies it)
```

Same feature name, three parallel locations. This IS feature-based organization —
just split across the conventional layers Astro expects.

### When to split a component into a subfolder

A single `.astro` or `.tsx` file is fine until it gets unwieldy. Split into a
subfolder when any of these are true:

| Signal | Action |
|---|---|
| File is 200+ lines | Extract logical sections into sub-components |
| Page imports 6+ components from the same domain | Group them in `components/<domain>/` |
| A feature has its own data shape, scripts, and styles | Use parallel-folder pattern |
| Two features share a component | Move it up one level or into `ui/` |

### Threshold by feature size

**Small (1–3 components, < 100 lines each):**
```
src/components/lab/my-feature.astro        ← one file is fine
src/scripts/lab/my-feature.ts             ← one script file
                                           ← styles as scoped <style> in the component
```

**Medium (3–8 components):**
```
src/components/lab/my-feature/
  index.astro          ← the entry point, imported by the page
  StepOne.astro
  StepTwo.astro
  Controls.astro
src/scripts/lab/my-feature/
  engine.ts
  data.ts
```

**Large (8+ components, complex state, own CSS vocabulary):**
```
src/components/lab/my-feature/   ← as above
src/scripts/lab/my-feature/      ← as above
src/styles/lab-my-feature.css    ← dedicated CSS file, scoped under .my-feature
```

### The `index.astro` convention

When a feature has its own subfolder, the entry-point component is named `index.astro`.
The page imports it as a folder:

```astro
---
// src/pages/lab/my-feature.astro
import MyFeature from '@/components/lab/my-feature/index.astro';
---
<BaseLayout title="My Feature">
  <MyFeature />
</BaseLayout>
```

This keeps the page file minimal — it only handles layout, title, and routing.

### What stays flat vs what gets a subfolder

```
src/components/lab/
  sql/                     ← ✅ subfolder — 11 components
  my-feature/              ← ✅ subfolder — 5+ components
  ArchitectureChapterPicker.astro  ← ✅ flat — single component
```

A single self-contained component that is used on one page does not need its own
subfolder. Only group when there are multiple related components.

### SSR vs static — grouping is the same

The parallel-folder pattern applies equally to static (`prerender = true`) and SSR
pages. The only SSR-specific consideration: if a feature's components fetch data
at request time, the fetching logic lives in an API route (`src/pages/api/`) and
the components call that route — same pattern regardless of how many components
the feature has.
