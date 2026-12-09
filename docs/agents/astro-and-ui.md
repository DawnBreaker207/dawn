# Astro, Components, Styling & TypeScript Conventions

> Split from [AGENTS.md](../../AGENTS.md). Read this when working on `.astro`/`.tsx` components, CSS/theming, layouts, typography, or client scripts.

---

## 2. File Type Decision Tree

```
Does this file render markup?
│
├── No  → .ts   (utility, data, type, server helper)
│
└── Yes
    │
    ├── Does it need useState / useEffect / useRef?
    │   ├── Yes → .tsx   (React island, used with client:* directive)
    │   └── No  → .astro (default for all components and pages)
    │
    └── Never use .jsx or .js for components
```

**`.astro`** — layout shells, blog components, lab components, pages, anything static or
server-rendered.

**`.tsx`** — only when React client-side lifecycle is genuinely required:
`CommandPalette`, `LabRail`, `TokenBurnRail`, `RecentActivity`,
`BlogStats`, `CommitGraph`, `GitActivity`.

**`.ts`** — pure logic: `src/lib/`, `src/lib/runtime/`, `src/data/*.ts`, `src/scripts/`,
`src/types/`.

---

## 5. Theme & Dark Mode

### How dark mode works

Dark mode is **class-based**, toggled by adding `dark` to `<html>`. The selectors in
`theme-colors.css` are:

```css
:root { /* light values */ }
:root.dark, .dark, html.dark, [data-theme='dark'] { /* dark values */ }
```

Tailwind's dark variant is configured to match:
```css
@custom-variant dark (&:where(.dark, .dark *));
```

There is **no** `prefers-color-scheme` media query. The JS toggle writes to
`localStorage` and applies the class on `<html>`.

### CSS custom property tokens

All semantic colors live in `src/styles/theme-colors.css`. Use them everywhere.

| Token | Light | Dark | Use for |
|---|---|---|---|
| `--bg` | `#ececed` | `#18181b` | Page background |
| `--bg-alt` | `#f7f7f9` | `#212126` | Cards, elevated panels |
| `--bg-subtle` | `#e0e0e4` | `#27272a` | Subtle backgrounds |
| `--bg-hover` | `#dcdce2` | `#2e2e36` | Hover states |
| `--border` | `#c9c9d1` | `#34343d` | Standard borders |
| `--fg` | `#18181b` | `#f4f4f5` | Primary text |
| `--fg-dim` | `#52525b` | `#a1a1aa` | Secondary text |
| `--fg-faint` | `#5f5f69` | `#8c8c96` | Muted text, icons |
| `--accent` | `#e11d48` | `#e11d48` | Brand red (same both themes) |
| `--accent-hover` | `#be123c` | `#f43f5e` | Accent hover |
| `--accent-dim` | `#be123c` | `#fb7185` | Soft accent (WCAG AA text) |

```html
<!-- ✅ correct — works in both themes -->
<div class="bg-(--bg) text-(--fg) border border-(--border)">

<!-- ❌ wrong — hardcodes a color, breaks light mode -->
<div class="bg-zinc-900 text-zinc-100">
```

### CSS specificity

Adding a new color to both themes means updating `theme-colors.css` in **both** the
`:root` block and the dark block. Never define a token only in one of them.

---

## 6. Styling: Where CSS Lives

### `global.css` — framework only

Only these things belong in `global.css`:
- `@import "tailwindcss"`, `@import "./theme-colors.css"`, `@plugin` declarations
- `@theme { }` — design tokens for Tailwind (font families, spacing, z-index, shadows, animation durations)
- `@keyframes` used by more than one component
- `@layer base` — browser reset rules
- `@layer utilities` — reusable custom classes: `.animate-wave`, `.no-scrollbar`, `.thin-scrollbar`, `.prose`, `.tip`

### `shell.css` — studio layout only

Only the VS Code-style editor shell:
`.studio-shell`, `.studio-workspace`, `.studio-main`, `.studio-content`,
`.explorer-row`, `.explorer-caret`, `.folder-open`, `.tab-bar`, `.sidebar-ext*`,
mobile panel behavior, version menu.

**Do not** add anything to `shell.css` unless it is part of the global editor chrome.

### Lab-specific CSS — isolated per lab

Each lab has its own visual language. Keep its CSS contained.

**Pattern:** create a dedicated CSS file scoped under a root class for that lab.
See `src/styles/simulation.css` as the reference model — all its rules are
scoped under `.sim-window { }` so they never leak.

```css
/* src/styles/lab-sql.css — example */
.sql-lab {
  --sql-cyan: #22d3ee;

  .fp-tag { ... }
  .mvcc-tbl { ... }
  .pool-slot { ... }
  .bt-log-line { ... }
}
```

Then import it in the lab page or in `BaseLayout` and wrap the page in `.sql-lab`.

**Do not** continue adding lab-specific classes to `global.css` — it is already
large and mixes concerns.

### Tailwind vs scoped `<style>` decision

| Need | Use |
|---|---|
| Spacing, flex/grid, typography, hover/focus states | Tailwind utility classes |
| Complex selectors, pseudo-elements, `::after`, `::marker` | Scoped `<style>` in `.astro` |
| Reusable pattern used across 3+ components | `@layer utilities` in `global.css` |
| Lab or feature-specific styles | Dedicated CSS file scoped under a root class |

---

## 7. Component Conventions

### Props interface

Every `.astro` component that accepts props needs an explicit `interface Props`:

```astro
---
interface Props {
  title: string;
  href: string;
  description?: string;
}
const { title, href, description } = Astro.props;
---
```

### React islands — client directives

```astro
<!-- use for below-the-fold widgets — loads after page is interactive -->
<TokenBurnRail client:idle />

<!-- use for above-the-fold critical interactive UI only -->
<CommandPalette client:load blogPosts={blogPosts} projects={projects} />

<!-- use for heavy components only visible on scroll -->
<HeavyComponent client:visible />
```

Default to `client:idle`. Avoid `client:only` — it skips SSR entirely.

### Scripts in `.astro`

Extract client-side behavior to `src/scripts/` and load as a module. Inline only for
~5-line snippets.

```astro
<!-- ✅ Astro bundles and deduplicates these automatically -->
<script src="@/scripts/app-shell.ts"></script>

<!-- ✅ fine for tiny one-offs -->
<script>
  document.getElementById('btn')?.addEventListener('click', () => { ... });
</script>
```

---

## 9. Astro Patterns

### Rendering mode

Every page must declare its rendering mode explicitly:

```astro
---
export const prerender = true;   // ← static (SSG), built at deploy time
                                  //   required for all /lab/* and /blog/* pages
---
```

API routes (`src/pages/api/`) are SSR by default — do **not** add `prerender = true` to them.
Omitting the declaration inherits the adapter's default (Vercel SSR), which may cause
unexpected build errors on static pages.

### Dynamic routes with `getStaticPaths`

Any page with a `[param]` or `[...slug]` segment must export `getStaticPaths` when
`prerender = true`. Pass route params and prefetched data as `props`:

```astro
---
export const prerender = true;

export async function getStaticPaths() {
  const posts = await getPosts();
  return posts.map((post) => ({
    params: { slug: post.id },
    props: { post },          // pass the full object — avoids re-fetching in the component
  }));
}

const { post } = Astro.props; // typed automatically from getStaticPaths return type
---
```

Never call `getPosts()` / `getCollection()` again inside the same component if
`getStaticPaths` already fetched the data — use the `props` from the path.

### View Transitions

This project uses Astro's `<ClientRouter />` for client-side navigation. It is
already wired in `BaseLayout.astro`. Do not remove it.

Implications:
- `document` and `window` listeners set at module load time survive page transitions.
  Use `document.addEventListener('astro:page-load', ...)` to re-run setup after
  each navigation.
- The global `<script>` tag in `.astro` files runs once per page load, but
  `astro:page-load` fires on every navigation including the first.
- Module-level state in `.ts` scripts persists across navigations — use this for
  session-like state (e.g. `LabRail`'s `persistedPick`), but be careful with
  event listener accumulation.

```ts
// ✅ safe — re-runs on every navigation
document.addEventListener('astro:page-load', () => {
  document.getElementById('btn')?.addEventListener('click', handler);
});

// ⚠️ runs once at load only — misses navigations if not inside astro:page-load
document.getElementById('btn')?.addEventListener('click', handler);
```

### Layouts

Every page wraps in `<BaseLayout>`. Provide `title` and `description` — both are
used for `<title>`, OpenGraph, and sitemap:

```astro
<BaseLayout
  title="SQL EXPLAIN Explorer"
  description="Interactive query plan simulator — Seq Scan vs B-Tree, MVCC, index sizing."
>
  ...content...
</BaseLayout>
```

For blog posts, the nesting is `BaseLayout > PostLayout` — `PostLayout` handles the
reading layout, TOC, tags, and related posts. Never bypass this hierarchy.

### Content rendering

Render MDX content with `render()` from `astro:content`:

```astro
---
import { render } from 'astro:content';
const { Content, headings } = await render(post);
---
<Content />
```

Do not import MDX files directly with `import`. Use the content collection API.

### Slots

Layouts accept named slots for page-specific injections:

```astro
<!-- in a layout -->
<slot name="head" />     <!-- extra <head> tags -->
<slot />                 <!-- main content -->

<!-- in a page -->
<BaseLayout>
  <Fragment slot="head">
    <meta name="robots" content="noindex" />
  </Fragment>
  <main>...</main>
</BaseLayout>
```

---

## 13. Rendering Budget — Static First

### Default: everything is static

This project deploys to Vercel. The goal is maximum static output — fast, cheap, no cold starts.

```
prerender = true  → built at deploy time, served from CDN edge. USE THIS EVERYWHERE.
prerender = false → rendered per-request on Vercel Function. AVOID unless necessary.
```

**Static pages** (`prerender = true`): all `/blog/*`, `/lab/*`, `/topics/*`, `/about`,
`/projects`, `/books`, `/now`, `/heatmap`, `/tokens` — anything whose content does not
change per user or per request.

**SSR pages** (omit `prerender`, or set `false`): only when the page content is
user-specific or cannot be known at build time. Currently none in this project.
Before adding one, ask: can the dynamic part be moved to an API route instead?

**API routes** (`src/pages/api/`): always SSR. They are the only server-rendered
boundary in this project. Dynamic data lives here, never in page components.

### Island budget — minimize client JS

Every `client:*` directive ships a React bundle. Keep islands small and few.

| Directive | When to use |
|---|---|
| `client:load` | Immediately interactive above-the-fold UI (CommandPalette) |
| `client:idle` | Interactive but not urgent — lab components, heavy widgets |
| `client:visible` | Rail widgets, below-fold content (CommitGraph, RecentActivity) |
| `client:only` | Avoid — skips SSR entirely, causes layout shift |

**Before making something a React island, ask:**
1. Does this component re-render based on user interaction? If no → `.astro`
2. Does it need `useEffect` / `useState`? If no → `.astro`
3. Can the interactivity be done in vanilla TS via `<script>`? If yes → `.astro` + script

**Pattern: static shell + API fetch in island**

```astro
<!-- page.astro — prerendered, zero JS -->
<BaseLayout title="Token Usage">
  <TokenBurnRail client:visible />  <!-- only this part is dynamic -->
</BaseLayout>
```

```tsx
// TokenBurnRail.tsx — fetches its own data client-side
export default function TokenBurnRail() {
  const [data, setData] = useState(null);
  useEffect(() => {
    fetch('/api/token-burn.json').then(r => r.json()).then(setData);
  }, []);
  ...
}
```

This keeps the page static while letting widgets hydrate with live data independently.

### `transition:persist` — use sparingly

```astro
<aside id="rail" transition:persist>
```

`transition:persist` preserves the element (and its React state) across View Transitions
navigations. Use it only on elements that are expensive to remount or hold meaningful
session state (the Rail, the sidebar). Do not apply it to page content — it will
prevent the content from updating on navigation.

---

## 14. Component Allocation Rules

### Extract vs keep inline

**Extract to a component when:**
- The same markup appears in **2 or more** different files
- The markup is **20+ lines** and has a clear semantic name
- It encapsulates a behavior (fetching, state, interaction)
- It is a reusable primitive that works across different contexts (`ui/` components)

**Keep inline when:**
- Used in exactly one file and tightly coupled to that page's data
- It is a simple list render (3-5 lines per item) — see `index.astro`'s post list
- Extracting it would require passing 4+ props just to replicate the same inline markup
- It is a one-off layout wrapper with no reuse potential

**Anti-pattern: extracting for the wrong reason**

```astro
<!-- ❌ don't extract this — it is 3 lines, used once, no semantic meaning -->
<!-- PostDateBadge.astro -->
<span class="font-mono text-xs text-(--fg-dim)">{date}</span>
```

```astro
<!-- ✅ this belongs inline -->
<span class="font-mono text-xs text-(--fg-dim)">{date}</span>
```

### Slots vs props

Use **slots** when the component controls layout but the caller controls content.
Use **props** when the component controls both layout and content.

```astro
<!-- ✅ slot — caller decides the content, component decides the wrapper -->
<PageTitle>SQL EXPLAIN Explorer</PageTitle>

<!-- ✅ prop — component owns all rendering for a simple value -->
<BlogMeta date={post.data.date} minutes={minutes} />

<!-- ❌ prop-as-markup — this should be a slot -->
<SomeCard titleHtml="<strong>hello</strong>" />
```

**Named slots for multi-region composition:**

```astro
<!-- Layout with two regions -->
<article>
  <header><slot name="header" /></header>
  <div><slot /></div>       <!-- default slot for body content -->
  <footer><slot name="footer" /></footer>
</article>
```

Prefer named slots over passing render functions or complex object props.

### Props discipline

A component with more than 4 props is a warning sign — it may be doing too much.
Options:
1. Split into smaller components
2. Accept a typed object prop instead of many primitives
3. Use slots for the parts the caller owns

```astro
<!-- ⚠️ too many loose props -->
<PostCard title={...} date={...} tags={...} image={...} href={...} minutes={...} summary={...} />

<!-- ✅ one typed object — mirrors the data shape -->
<PostCard post={post} />
```

### Component layer rules

| Layer | Lives in | Rule |
|---|---|---|
| `ui/` | `src/components/ui/` | Fully dumb — zero data fetching, zero page awareness |
| `blog/`, `lab/`, `home/` etc. | domain sub-folder | May import from `lib/` and `data/`, must not cross domains |
| `shell/` | `src/components/shell/` | May import site config and nav — must not import blog/lab logic |
| `widget/` | `src/components/widget/` | Fetches from API routes at runtime — no build-time data |

A `ui/` component that starts importing from `@/lib/utils/blog` has drifted into the
`blog/` layer — move it there.

A `shell/` component that imports lab data has leaked concerns — refactor.

### Script reuse

Vanilla TS scripts (`src/scripts/`) follow the same domain rules:

- `src/scripts/app-shell.ts` — runs on every page (loaded by `BaseLayout`)
- `src/scripts/site.ts`, `src/scripts/extras.ts` — global but non-critical behavior
- `src/scripts/lab/<name>/` — loaded only by that lab's page, not shared

Do not import a lab script into another lab or into a global script.

---

## 21. TypeScript Conventions

**`interface` vs `type`:**
- `interface` for object shapes that describe a thing: component props, API responses, data models
- `type` for unions, intersections, aliases, utility compositions

```ts
// ✅ interface for a shape
interface LabEntry { href: string; title: string; tag: string; }

// ✅ type for a union or alias
type RenderMode = 'static' | 'ssr';
type Post = CollectionEntry<'blog'>;
```

**No `as` casting without a comment:**
```ts
// ❌
const data = response as MyType;

// ✅ — explain why the cast is safe
const data = response as MyType; // API contract guarantees this shape
```

**No `any`:**
```ts
// ❌
function parse(input: any) { ... }

// ✅ use unknown + narrowing, or the actual type
function parse(input: unknown) { ... }
```

**Server vs client types:**
Types used only in server/API code go in `src/types/server.ts`.
Types shared between server and client go in `src/types/index.ts` or a domain file.
Never import a server-only type (Prisma models, raw DB rows) in a component.

---

## 28. iframe Usage Rules

Only third-party embeds (Giscus comments, YouTube) use iframes. Anything you build
yourself — simulations, animations, isolated page sections — is an Astro component
or vanilla TS, never an iframe.

---

## 30. Typography & Font Size Scale (Root Reference)

All content pages (`/`, `/about`, `/now`, `/projects`, `/books`, `/blog`, `/topics`, `/heatmap`, `/tokens`) must follow the root typography scale defined by `src/components/home/Hero.astro`, `src/pages/index.astro`, and `src/pages/about/index.astro`. Never shrink readable body or list text below `text-sm sm:text-base`.

| Role | Tailwind Classes | Notes |
|---|---|---|
| **Page H1 (`<h1>`)** | `text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight` | Hero may scale to `xl:text-6xl` |
| **Lead / Hero Subtitle** | `text-base sm:text-lg md:text-xl leading-relaxed` | Or `text-base sm:text-lg leading-relaxed` |
| **Section H2 (`<h2>`)** | `text-xl sm:text-2xl md:text-3xl font-bold tracking-tight` | Standard section heading across all pages |
| **Card / Item Title** | `text-base sm:text-lg font-bold` (or `font-semibold`) | Game names, project titles, card titles |
| **Body / List / Description** | `text-sm sm:text-base leading-relaxed` | Minimum readable size for paragraphs, lists, and descriptions |
| **Eyebrow / Mono Meta / Badges** | `text-xs sm:text-sm` (never `< 12px`) | Avoid `text-[10px]` / `text-[11px]` for readable labels |

---

## 32. UI/UX Quality & Anti-Slop Guardrails

Rules to prevent layout breakage, accessibility gaps, View Transitions bugs, and generic "AI slop" patterns across the Studio UI.

### 32.1 Studio Shell Layout & Responsive Grids

- **Use Container Queries inside `.studio-main`:** Because `.studio-main` sits between a `260px` Sidebar and a `360px` Rail on desktop (`>= 1024px`), its actual width on `1024px–1366px` laptops is much narrower than the viewport. Prefer CSS Container Queries (`@container` on `.studio-content` / section wrappers, e.g. `@md:grid-cols-2`, `@xl:grid-cols-3`) over viewport breakpoints (`md:grid-cols-3`, `lg:grid-cols-12`) for multi-column grids inside page content.
- **Only use defined Tailwind v4 breakpoints:** Never use undefined responsive prefixes such as `xs:` unless explicitly defined in `@theme` inside `src/styles/global.css`.
- **No nested scroll traps:** Never place fixed-height scrollable containers (`lg:h-[540px] overflow-y-auto`) inside `.studio-content`, which is already the primary vertical scroll container.
- **Guard fixed-track CSS grids:** When using fixed thumbnail tracks (e.g. `grid-cols-[56px_1fr_auto]`), never render the first column conditionally without a fallback placeholder — otherwise text collapses into the `56px` track when the image is missing.

### 32.2 Visual Restraint & Anti-AI-Slop

- **One unified brand gradient for page `<h1>`s:** Main page `<h1>` headings use the signature Dawn Ruby→Amber gradient (`bg-gradient-to-r from-rose-600 via-pink-600 to-amber-500 bg-clip-text text-transparent dark:from-rose-400 dark:via-pink-400 dark:to-amber-300`). Do **not** invent off-brand gradients (cyan/indigo/fuchsia/violet) on subpages, and always include the `dark:` stops.
- **No decorative `animate-pulse` dots:** Reserve `animate-pulse` for genuinely live/realtime telemetry. Never put pulsing status dots on static labels (`Open to work`, `coding mode`, or static header breadcrumbs).
- **No fake window chrome inside cards:** The site already lives inside a Studio IDE shell. Do **not** draw decorative macOS 3-dot bars or non-interactive `_ □ ✕` window controls inside cards or error boxes.
- **One consistent card & button language:** Standard content pages use `rounded-xl border border-(--border) bg-(--bg-alt)` with `hover:border-(--accent)`. Do **not** mix flat Linear buttons, neo-brutalist hard shadows (`shadow-[3px_3px_0_var(--border)]`), and multi-layer retro shadows on the same surface (only `/arcade` and `/guestbook` may use the scoped `.pixel-arcade` theme).
- **No duplicate breadcrumb bars:** `BaseLayout` already renders `<Breadcrumb />`. Do **not** add a second `● ~/dawn/<page>` path row inside page headers. Whenever adding a new top-level route, register it in `src/components/shell/Breadcrumb.astro` (with `aria-label="Breadcrumb"` and `aria-current="page"` on the current item).
- **All 3 themes (`light`, `dark`, `matrix`) must stay token-driven:** Never hardcode hex/oklch colors (such as inline `<code>` purples) in `global.css` or components — define tokens in `src/styles/theme-colors.css` across `:root`, dark, and `.matrix`.

### 32.3 Icons, Typography & Media Loading

- **Enforce `>= 12px` readable text:** Follow §30 and avoid `text-[9px]`, `text-[10px]`, or `text-[11px]` for readable labels, chart axis ticks, and badges.
- **Consistent SVG icons in chrome:** Use crisp inline SVGs for structural controls (never mix Unicode symbols like `◐` / `⛶` or platform emojis with SVGs in navigation or toolbars).
- **External stylesheets belong in `<head>`:** Never place `<link rel="stylesheet">` (e.g. Google Fonts) inside `<body>`; inject them via `<slot name="head" />` in `BaseLayout.astro` to avoid FOUT/layout shift.

### 32.4 Interaction, Accessibility & View Transitions Safety

- **Mobile/tablet feature parity:** Never hide essential reading or interaction UI (such as `TableOfContents` or `Reactions`) with `hidden lg:block` without providing a mobile-accessible equivalent.
- **Touch & keyboard-accessible visualizations:** Chart tooltips and interactive SVG/HTML widgets must work on tap/click and keyboard focus (`:focus-visible`), not `:hover` alone, and must clamp/flip so they never clip at container edges.
- **Explicit `aria-pressed` on toggle groups:** Every filter tab or view-mode toggle group must set and update `aria-pressed="true"|"false"` on click.
- **Honest search & empty states:** Every client-side search/filter must render an explicit empty state when 0 items match, and clearly communicate its scope (never silently filter only page 1 of a paginated list without indicating it).
- **No dead affordances:** Never apply `cursor-pointer` or press animations to cards or keycaps that do not execute an action on click.
- **No duplicate card links:** Do not wrap both a card's title and its description in separate `<a>` tags pointing to the same URL; keep one primary link per card destination to avoid redundant keyboard Tab stops.
- **Safe `astro:page-load` listeners:** Because `<ClientRouter />` persists `window` and `document` across navigations, never attach `window`/`document` listeners inside `astro:page-load` without either cleaning them up on `astro:before-swap` or guarding with a DOM `dataset.bound` / module flag. Never call a setup function both at top-level AND on `astro:page-load` without an idempotency guard.
- **Single source of truth:** Do not hardcode duplicate arrays of projects, repo URLs, or terminal commands when canonical data (`src/data/projectsData.json`, `GITHUB_REPO_PATH` in `src/lib/site.ts`, `CommandPalette.tsx`) already exists.
