import { FALLBACK_DOTFILES } from '@/data/dotfiles';
import { getCollection } from 'astro:content';
import { getPosts, slugify } from '@/lib/utils/blog';
import { SITE_URL } from '@/lib/site';
import { headerNavLinks } from '@/lib/nav';
import { CURRICULUM_MODULES, getLessonHref } from '@/data/curriculum';
import buildStats from '@/build-stats.json';
import type { APIRoute } from 'astro';

export const prerender = true;

const dedicatedLabRoutes = [
  '/lab',
  '/lab/architecture',
  '/lab/aws-cloud',
  '/lab/distributed',
  '/lab/foundations',
  '/lab/k8s',
  '/lab/microservices',
  '/lab/security',
  '/lab/system-design',
  '/lab/java',
  '/lab/sql',
  '/lab/git',
  '/lab/angular',
  '/lab/devops',
  '/lab/spider',
  '/lab/terminal',
  '/lab/pathfinding',
  '/lab/2048',
  '/lab/boids',
  '/lab/typing',
  '/lab/quiz',
  '/lab/lb-defense',
  '/lab/kafka-sim',
  '/lab/jvm-sim',
  '/lab/db-sim',
];

const excludedFromSitemap = new Set(['/guestbook', '/heatmap', '/tokens']);

const staticRoutes = [
  '/',
  ...headerNavLinks.map((l) => l.href).filter((href) => !excludedFromSitemap.has(href)),
  '/now',
  '/books',
  '/gists',
  '/dotfiles',
  '/topics',
  '/arcade',
  '/playground',
  '/playground/aquarium',
  '/playground/bonsai',
  '/playground/pipes',
  ...dedicatedLabRoutes,
];

type Url = { loc: string; lastmod?: string };

const entry = (u: Url): string =>
  `  <url><loc>${SITE_URL}${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`;

export const GET: APIRoute = async () => {
  const posts = await getPosts();
  const gists = await getCollection('gists');
  const tags = [...new Set(posts.flatMap((p) => p.data.tags ?? []))];

  const defaultLastmod =
    buildStats.commitDate && !Number.isNaN(Date.parse(buildStats.commitDate))
      ? new Date(buildStats.commitDate).toISOString()
      : undefined;

  const lessonRoutes: Url[] = CURRICULUM_MODULES.flatMap((mod) =>
    mod.lessons.map((lesson) => ({
      loc: getLessonHref(lesson.id),
      lastmod: defaultLastmod,
    }))
  );

  const urls: Url[] = [
    ...staticRoutes.map((l) => ({ loc: l, lastmod: defaultLastmod })),
    ...lessonRoutes,
    ...posts.map((p) => ({ loc: `/blog/${p.id}`, lastmod: (p.data.updated ?? p.data.date).toISOString() })),
    ...gists.map((g) => ({ loc: `/gists/${g.id}`, lastmod: (g.data.updated ?? g.data.date).toISOString() })),
    ...FALLBACK_DOTFILES.map((f) => ({ loc: `/dotfiles/${f.path}`, lastmod: defaultLastmod })),
    ...tags.map((t) => ({ loc: `/topics/${slugify(t)}`, lastmod: defaultLastmod })),
  ].filter((u, i, all) => all.findIndex((x) => x.loc === u.loc) === i);

  const body =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map(entry).join('\n') +
    `\n</urlset>\n`;
  return new Response(body, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
