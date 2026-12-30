import type { APIRoute } from 'astro';
import { getPosts } from '@/lib/utils/blog';
import { CURRICULUM_MODULES, CURRICULUM_TRACKS, getLessonHref } from '@/data/curriculum';
import { LABS } from '@/data/labs';
import { ACHIEVEMENTS } from '@/data/achievements';
import { SITE, SITE_URL } from '@/lib/site';

export const prerender = true;

export const GET: APIRoute = async () => {
  const posts = await getPosts();
  const totalLessons = CURRICULUM_MODULES.reduce((sum, mod) => sum + mod.lessons.length, 0);

  const lines: string[] = [
    `# ${SITE.title}`,
    '',
    `> ${SITE.description} Authored by ${SITE.fullName} (Dawn), a software engineer based in Hanoi covering Java, Spring Boot, TypeScript, PostgreSQL, cloud architecture, and ${totalLessons} interactive 2.5D system simulations across ${CURRICULUM_TRACKS.length} canonical tracks.`,
    '',
    '## Core Pages',
    `- [Home](${SITE_URL}/): Overview of latest engineering posts, interactive labs, and featured projects.`,
    `- [Interactive Architecture Lab](${SITE_URL}/lab): Directory of ${totalLessons} visual 2.5D system simulations and standalone engineering playgrounds.`,
    `- [Engineering Blog](${SITE_URL}/blog): Technical articles and engineering notes.`,
    `- [Projects](${SITE_URL}/projects): Portfolio of personal and production software projects.`,
    `- [About](${SITE_URL}/about): Background, skills, and career timeline of ${SITE.fullName}.`,
    `- [Now](${SITE_URL}/now): What ${SITE.fullName} is building, learning, reading, and playing right now.`,
    `- [Gists](${SITE_URL}/gists): Short, copy-ready snippets for Git, PowerShell 5.1, WSL2, VS Code, Docker/k3d, and AI workflows.`,
    `- [Dotfiles](${SITE_URL}/dotfiles): Sanitized workstation configs and AI coding agent workflow files.`,
    `- [RSS Feed](${SITE_URL}/rss.xml): Full-text XML feed of published articles.`,
    `- [Sitemap](${SITE_URL}/sitemap.xml): Canonical XML sitemap of indexable URLs.`,
    '',
    '## Blog Posts',
    ...posts.map((p) => {
      const date = p.data.date.toISOString().split('T')[0];
      const summary = p.data.summary ? ` — ${p.data.summary}` : '';
      return `- [${p.data.title}](${SITE_URL}/blog/${p.id}) (${date})${summary}`;
    }),
    '',
    '## Interactive Architecture Tracks & Simulations',
  ];

  for (const track of CURRICULUM_TRACKS) {
    lines.push(`### ${track.title}`);
    lines.push(track.subtitle);
    const modules = CURRICULUM_MODULES.filter((m) => m.trackId === track.id);
    for (const mod of modules) {
      for (const lesson of mod.lessons) {
        lines.push(`- [${lesson.title}](${SITE_URL}${getLessonHref(lesson.id)}) (${mod.title})`);
      }
    }
    lines.push('');
  }

  const standalonePlaygrounds = LABS.filter((l) =>
    ['/lab/pathfinding', '/lab/spider', '/lab/2048', '/lab/boids', '/lab/typing', '/lab/quiz', '/lab/lb-defense', '/lab/kafka-sim', '/lab/jvm-sim', '/lab/db-sim'].includes(l.href)
  );
  lines.push('## Standalone Playgrounds & Developer Tools');
  lines.push(`- [Playground](${SITE_URL}/playground): Linux-inspired ASCII terminal toys (Aquarium, Bonsai, Pipes) and browser mini-games.`);
  lines.push(`- [ASCII Aquarium](${SITE_URL}/playground/aquarium): Animated monospace fish tank with click-to-feed pellets.`);
  lines.push(`- [ASCII Bonsai](${SITE_URL}/playground/bonsai): Procedural bonsai tree generator with live growth animation.`);
  lines.push(`- [ASCII Pipes](${SITE_URL}/playground/pipes): Classic multicolor box-drawing terminal screensaver.`);
  lines.push(`- [Arcade Trophy Room](${SITE_URL}/arcade): Retro pixel achievement hub with ${ACHIEVEMENTS.length} hidden easter eggs and quick-play engineering mini-games.`);
  lines.push(`- [Interactive CLI Terminal](${SITE_URL}/lab/terminal): Browser REPL for exploring posts, projects, and themes.`);
  for (const lab of standalonePlaygrounds) {
    lines.push(`- [${lab.title}](${SITE_URL}${lab.href}): ${lab.intro}`);
  }
  lines.push('');

  return new Response(lines.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
