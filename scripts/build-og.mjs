// Generates monochrome-graphic OG images (1200x630 PNG) for every blog post
// into `public/og/<slug>.png` before `astro build` (public/ is copied to dist).
// Run as `node scripts/build-og.mjs`. Requires `npm i -D satori @resvg/resvg-js`.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createElement as h } from 'react';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';

const BLOG_DIR = join(process.cwd(), 'data', 'blog');
const GISTS_DIR = join(process.cwd(), 'data', 'gists');
const OUT_DIR = join(process.cwd(), 'public', 'og');

const W = 1200;
const H = 630;

const FONT_DIR = join(process.cwd(), 'node_modules', '@fontsource', 'outfit', 'files');
// `latin` holds plain ASCII; `latin-ext` only adds accented letters, so both are loaded (latin first).
const fonts = [
  { name: 'Outfit', weight: 700, data: readFileSync(join(FONT_DIR, 'outfit-latin-700-normal.woff')) },
  { name: 'Outfit', weight: 400, data: readFileSync(join(FONT_DIR, 'outfit-latin-400-normal.woff')) },
  { name: 'Outfit', weight: 700, data: readFileSync(join(FONT_DIR, 'outfit-latin-ext-700-normal.woff')) },
  { name: 'Outfit', weight: 400, data: readFileSync(join(FONT_DIR, 'outfit-latin-ext-400-normal.woff')) },
];

function parseFrontmatter(raw) {
  const m = raw.match(/^---\s*\n([\s\S]*?)\n---/);
  if (!m) return {};
  const body = m[1];
  const field = (name) => {
    const fm = body.match(new RegExp(`^${name}:\\s*(.+?)\\s*$`, 'm'));
    return fm ? fm[1].replace(/^["']|["']$/g, '') : '';
  };
  const tagsMatch = body.match(/^tags:\s*\[([^\]]*)\]/m);
  const tags = tagsMatch
    ? tagsMatch[1]
        .split(',')
        .map((t) => t.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean)
    : [];
  const date = field('date') ? new Date(field('date')) : null;
  return {
    title: field('title'),
    summary: field('summary'),
    date,
    tags,
  };
}

function formatDate(d) {
  if (!d) return '';
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function layout({ title, summary, tags, dateStr }) {
  return h(
    'div',
    {
      style: {
        width: W,
        height: H,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '72px 80px',
        background: 'linear-gradient(135deg, #12131c 0%, #1a1b26 55%, #24283b 100%)',
        color: '#e0e2ec',
        fontFamily: 'Outfit',
      },
    },
    h('div', {
      style: { fontSize: 22, color: '#9aa1b8', fontFamily: 'Outfit' },
      children: `~/dawn.io.vn`,
    }),
    h(
      'div',
      { style: { display: 'flex', flexDirection: 'column' } },
      h('div', {
        style: {
          fontSize: 64,
          fontWeight: 700,
          lineHeight: 1.12,
          letterSpacing: '-0.02em',
          color: '#e0e2ec',
          maxWidth: 1000,
        },
        children: title,
      }),
      summary &&
        h('div', {
          style: {
            marginTop: 28,
            fontSize: 26,
            lineHeight: 1.5,
            color: '#a9b1d6',
            maxWidth: 900,
          },
          children: summary,
        }),
      tags.length > 0 &&
        h(
          'div',
          {
            style: {
              display: 'flex',
              gap: 12,
              marginTop: 34,
              flexWrap: 'wrap',
            },
          },
          tags.slice(0, 5).map((t) =>
            h(
              'div',
              {
                style: {
                  padding: '6px 14px',
                  borderRadius: 999,
                  border: '1px solid rgba(122,162,247,0.35)',
                  color: '#89b4fa',
                  fontSize: 22,
                  lineHeight: 1.2,
                },
                children: `#${t}`,
              }
            )
          )
        )
    ),
    h('div', {
      style: { fontSize: 20, color: '#565f89', fontFamily: 'Outfit' },
      children: dateStr ? `${dateStr}  ·  dawn · personal blog` : 'dawn · personal blog',
    })
  );
}

async function generate() {
  mkdirSync(OUT_DIR, { recursive: true });
  const files = readdirSync(BLOG_DIR).filter((f) => f.endsWith('.mdx'));
  let count = 0;
  for (const file of files) {
    const slug = file.replace(/\.mdx$/, '');
    const meta = parseFrontmatter(readFileSync(join(BLOG_DIR, file), 'utf8'));
    if (!meta.title) continue;
    const svg = await satori(layout({ ...meta, dateStr: formatDate(meta.date) }), {
      width: W,
      height: H,
      fonts,
    });
    const png = new Resvg(svg, { fitTo: { mode: 'width', value: W } }).render().asPng();
    writeFileSync(join(OUT_DIR, `${slug}.png`), png);
    count += 1;
  }
  console.log(`[build-og] generated ${count} og image(s) -> public/og/`);
  await generateGists();
  await generateLessons();
}

async function generateGists() {
  let gistFiles = [];
  try {
    gistFiles = readdirSync(GISTS_DIR).filter((f) => f.endsWith('.mdx'));
  } catch {
    return;
  }
  let count = 0;
  for (const file of gistFiles) {
    const slug = file.replace(/\.mdx$/, '');
    const meta = parseFrontmatter(readFileSync(join(GISTS_DIR, file), 'utf8'));
    const svg = await satori(
      layout({
        title: meta.title || slug,
        summary: meta.summary || '',
        tags: meta.tags || [],
        dateStr: meta.date ? `${formatDate(meta.date)}  ·  Snippets` : 'Snippets',
      }),
      { width: W, height: H, fonts },
    );
    const png = new Resvg(svg, { fitTo: { mode: 'width', value: W } }).render().asPng();
    writeFileSync(join(OUT_DIR, `gist-${slug}.png`), png);
    count += 1;
  }
  console.log(`[build-og] generated ${count} snippet og image(s) -> public/og/gist-*.png`);
}

// One card per lab lesson (`public/og/lab-<lessonId>.png`, git-ignored, rebuilt on every build).
// curriculum.ts has no imports, so Node can load it directly.
async function generateLessons() {
  const { CURRICULUM_MODULES } = await import(pathToFileURL(join(process.cwd(), 'src', 'data', 'curriculum.ts')).href);
  let count = 0;
  for (const mod of CURRICULUM_MODULES) {
    for (const lesson of mod.lessons) {
      const svg = await satori(
        layout({
          title: lesson.title,
          summary: `${mod.title} · step-by-step interactive 3D simulation`,
          tags: [mod.trackId],
          dateStr: 'Interactive lab',
        }),
        { width: W, height: H, fonts },
      );
      const png = new Resvg(svg, { fitTo: { mode: 'width', value: W } }).render().asPng();
      writeFileSync(join(OUT_DIR, `lab-${lesson.id}.png`), png);
      count += 1;
    }
  }
  console.log(`[build-og] generated ${count} lab lesson og image(s) -> public/og/lab-*.png`);
  await generateStandaloneLabs();
}

const STANDALONE_LABS = [
  { id: '2048', title: '2048 Studio Edition', summary: 'Playable 4x4 sliding tile puzzle — keyboard, WASD & swipe.', tag: 'playable' },
  { id: 'boids', title: 'Boids Flock Toy', summary: 'Interactive 2D Reynolds boids flocking simulation with 110 agents.', tag: 'simulation' },
  { id: 'db-sim', title: 'Database Engine Simulator', summary: 'Live 2D PostgreSQL vs MySQL InnoDB profiler: B-Tree, Buffer Pool, WAL & MVCC.', tag: 'database' },
  { id: 'jvm-sim', title: 'Java Runtime & JVM Simulator', summary: 'Live 2D JVM profiler: Platform vs Virtual Threads (Loom), Heap & Auto GC.', tag: 'java' },
  { id: 'kafka-sim', title: 'Kafka Partitions & Lag Simulator', summary: '2.5D Apache Kafka sandbox: partitions, consumer groups, hot keys & DLQ.', tag: 'streaming' },
  { id: 'lb-defense', title: 'Load Balancer Simulator', summary: '2.5D L7 load balancer sandbox: scaling nodes, Redis cache, WAF & slow-node chaos.', tag: 'systems' },
  { id: 'pathfinding', title: 'Pathfinding Visualizer', summary: 'Visualize A*, Dijkstra & BFS step-by-step on a drawable maze canvas.', tag: 'algorithms' },
  { id: 'quiz', title: 'Dev Quiz: HTTP, Git & Incidents', summary: 'Ten real-world scenarios: HTTP codes, Git commands & production incident triage.', tag: 'quiz' },
  { id: 'spider', title: 'Spider Kinematics Canvas', summary: 'Interactive inverse kinematics spider simulation on HTML5 Canvas.', tag: 'simulation' },
  { id: 'terminal', title: 'Interactive CLI Terminal', summary: 'Browser command-line REPL for browsing blog posts, projects & themes.', tag: 'cli' },
  { id: 'typing', title: 'Code Typing Test', summary: 'Practice typing real Java, SQL, Git, TypeScript & Docker snippets.', tag: 'practice' },
];

const HUB_PAGES = [
  { id: 'home', title: 'Tung Anh (Dawn) — Software Engineer', summary: 'Personal engineering workbench exploring Java, Spring, TypeScript, PostgreSQL & 138+ interactive 2.5D system simulations.', tag: 'dawn.io.vn' },
  { id: 'lab', title: 'Interactive Architecture & Coding Labs', summary: '138+ visual 2.5D system simulations across 12 engineering tracks, live profilers & playable developer sandboxes.', tag: 'labs' },
  { id: 'blog', title: 'Engineering Blog & Notes', summary: 'Articles, tutorials, and deep-dives on Java, Spring Boot, PostgreSQL, Angular, and distributed systems.', tag: 'blog' },
  { id: 'gists', title: 'Snippets — Working Engineering Notes', summary: 'Copy-ready snippets for Java, Go, PostgreSQL, Redis, Angular, Docker, Git, and AI agent guardrails.', tag: 'snippets' },
  { id: 'dotfiles', title: 'Setup & Dotfiles', summary: 'Sanitized Windows, WSL2, JetBrains, VS Code, and AI CLI configs plus reusable project blueprints.', tag: 'setup' },
  { id: 'projects', title: 'Software Engineering Projects', summary: 'Selected production systems, open-source work, and fullstack architecture experiments.', tag: 'projects' },
  { id: 'about', title: 'About Tung Anh (Dawn)', summary: 'Software engineer based in Hanoi — background, technical journey, and career timeline.', tag: 'about' },
  { id: 'now', title: 'Now · What I’m Focused On', summary: 'Current projects, deep-dive learning radar, books on the nightstand, and downtime.', tag: 'now' },
  { id: 'books', title: 'Engineering & Reading Bookshelf', summary: 'Books on software architecture, databases, systems design, and personal growth.', tag: 'books' },
  { id: 'topics', title: 'Topics & Engineering Tags', summary: 'Browse articles and technical notes grouped by topic and technology.', tag: 'topics' },
  { id: 'arcade', title: 'Dawn Studio Arcade & Trophies', summary: 'Retro pixel achievement room, hidden easter eggs, and quick-play engineering mini-games.', tag: 'arcade' },
  { id: 'playground', title: 'Playground — Terminal Toys & Mini-Games', summary: 'Linux-inspired ASCII terminal toys (aquarium, bonsai, pipes) and interactive browser mini-games.', tag: 'playground' },
  { id: 'playground-aquarium', title: 'ASCII Aquarium', summary: 'Linux asciiquarium-inspired animated monospace fish tank with click-to-feed pellets.', tag: 'ascii' },
  { id: 'playground-bonsai', title: 'ASCII Bonsai', summary: 'Procedural cbonsai-inspired ASCII bonsai tree generator with live growth animation and leaf palettes.', tag: 'ascii' },
  { id: 'playground-pipes', title: 'ASCII Pipes', summary: 'Classic pipes.sh multicolor box-drawing terminal screensaver across light, dark, and matrix themes.', tag: 'ascii' },
];

async function generateStandaloneLabs() {
  for (const lab of STANDALONE_LABS) {
    const svg = await satori(
      layout({
        title: lab.title,
        summary: lab.summary,
        tags: [lab.tag],
        dateStr: 'Interactive lab',
      }),
      { width: W, height: H, fonts },
    );
    const png = new Resvg(svg, { fitTo: { mode: 'width', value: W } }).render().asPng();
    writeFileSync(join(OUT_DIR, `lab-${lab.id}.png`), png);
  }
  console.log(`[build-og] generated ${STANDALONE_LABS.length} standalone lab og image(s) -> public/og/lab-*.png`);

  for (const page of HUB_PAGES) {
    const svg = await satori(
      layout({
        title: page.title,
        summary: page.summary,
        tags: [page.tag],
        dateStr: 'dawn.io.vn',
      }),
      { width: W, height: H, fonts },
    );
    const png = new Resvg(svg, { fitTo: { mode: 'width', value: W } }).render().asPng();
    writeFileSync(join(OUT_DIR, `page-${page.id}.png`), png);
  }
  console.log(`[build-og] generated ${HUB_PAGES.length} hub page og image(s) -> public/og/page-*.png`);
}

generate().catch((err) => {
  console.error('[build-og] failed:', err);
  process.exit(1);
});