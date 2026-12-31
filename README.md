# Dawn Blog

Personal engineering workbench, digital garden, and interactive 2.5D architecture lab at **[dawn.io.vn](https://dawn.io.vn)**.

Built for documenting backend engineering notes (Java 21/25, Spring Boot, Go, PostgreSQL), exploring systems through visual simulations, and sharing sanitized workstation setups.

![Dawn Blog preview](./public/static/images/twitter-card.png)

## Why This Exists

- **Learn by building and explaining:** long-form articles in `/blog` alongside quick, copy-ready notes in `/gists`.
- **Interactive over static diagrams:** custom 2.5D SVG simulation engine (`/lab`) covering system design, JVM, databases, cloud, and distributed systems — plus browser sandboxes and ASCII terminal toys (`/playground`).
- **Real developer workbench:** live GitHub telemetry (`/heatmap`), curated reading log (`/books`), current focus (`/now`), and sanitized workstation & AI agent configs (`/dotfiles`).
- **Static-first, fast by default:** pages prerender to CDN edge while dynamic GitHub/analytics data lives strictly behind cached SSR API routes.

## Quick Start

Requires **Node.js >= 22.12.0** (see `package.json`).

```bash
git clone https://github.com/DawnBreaker207/dawn.git
cd dawn
npm install
npm run dev
```

Open `http://localhost:4321`.

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the local Astro dev server (`localhost:4321`) |
| `npm run build` | Full production build: `prisma generate`, Notion sync, stats, OG images, books data, and `astro build` |
| `npm run preview` | Preview the built output locally |
| `npm run sync:notion` | Pull `now.json` and `timeline.json` from Notion |
| `npm run check:db` | Verify the Prisma PostgreSQL connection |
| `npm run check:diagrams` | Audit simulation diagram structure and geometry |
| `npm run seo:check` | Audit built HTML for SEO, metadata, links, and analytics regressions |

> Optional on-demand performance audit with the dev server running: `npx unlighthouse --site http://localhost:4321` (not installed in this repo).

> **Note:** Always run `npm run build` instead of `astro build` directly so generated OG images, stats, and book data stay in sync.

## Tech Stack

- **Framework:** Astro 7 (SSG + Vercel adapter for SSR API routes) with View Transitions
- **Interactivity:** React 19 islands only where client state is needed
- **Styling:** Tailwind CSS v4 + CSS custom properties across **Light**, **Dark**, and **Matrix** themes
- **Content & Code:** MDX + Astro Content Collections + Expressive Code (`ec.config.mjs`)
- **Data & Ops:** Prisma + PostgreSQL, Notion CMS sync, Umami analytics, Giscus comments

## Repository Layout

```text
├── data/
│   ├── blog/           # Long-form engineering articles (.mdx)
│   └── gists/          # Short backend & daily tooling snippets (.mdx)
├── docs/agents/        # Contributor & AI agent domain rules (routed from AGENTS.md)
├── public/             # Static assets, icons, and generated OG images
├── scripts/            # Build-time sync, OG generation, and diagram checks
└── src/
    ├── components/     # Shell, home, blog, lab, and runtime UI widgets
    ├── data/           # Curriculum, scenes (139 files), profile & dotfiles snapshots
    ├── layouts/        # BaseLayout, PostLayout, ListLayout, Lab layouts
    ├── lib/            # Shared utilities, caching, SEO, and server-only runtime helpers
    ├── pages/          # Static pages and SSR API routes (/api/*)
    ├── scripts/        # Lightweight client-side behaviors
    └── styles/         # theme-colors.css, global.css, shell.css, scoped lab styles
```

## Key Routes

| Route | Purpose |
| --- | --- |
| `/` | Home overview, featured labs, projects, and latest writings |
| `/blog` | Engineering journal and series |
| `/gists` | Short copy-ready snippets (18 notes: Java, Go, PostgreSQL, Redis, Angular, Docker, Git, AI rules) |
| `/dotfiles` | Sanitized workstation setup, IDE notes, and AI agent rules/skills (32 files) |
| `/lab` | Interactive 2.5D architecture tracks and standalone simulations |
| `/playground` | ASCII terminal toys (Aquarium, Bonsai, Pipes) and mini-games |
| `/about` | Bio, Neofetch profile card, stack, dev environment, and career timeline |
| `/heatmap` | Live GitHub telemetry gauges, language breakdown, and contribution graphs |
| `/now`, `/books`, `/projects`, `/guestbook` | Current focus, reading list, portfolio, and visitor notes |

## Credits & Inspiration

- Inspired by [leohuynh.dev](https://www.leohuynh.dev/) and the developer digital-garden community.
- Media credits: [Unsplash](https://unsplash.com/), [GIPHY](https://giphy.com/), and [Storyset](https://storyset.com/).

## License

Licensed under the [MIT License](./LICENSE). Copyright © 2026 Tung Anh Ngo (Dawn).
