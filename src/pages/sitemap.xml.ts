import fs from 'node:fs';
import path from 'node:path';
import { FALLBACK_DOTFILES } from '@/data/dotfiles';
import { getCollection } from 'astro:content';
import { getPosts, POSTS_PER_PAGE, slugify } from '@/lib/utils/blog';
import { SITE_URL } from '@/lib/site';
import { headerNavLinks } from '@/lib/nav';
import { CURRICULUM_MODULES, getLessonHref } from '@/data/curriculum';
import { LAB_TRACK_PAGES } from '@/data/lab-track-pages';
import projectsData from '@/data/projectsData.json';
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

const HUB_OG: Record<string, string> = {
  '/': 'page-home',
  '/blog': 'page-blog',
  '/projects': 'page-projects',
  '/lab': 'page-lab',
  '/gists': 'page-gists',
  '/dotfiles': 'page-dotfiles',
  '/topics': 'page-topics',
  '/arcade': 'page-arcade',
  '/books': 'page-books',
  '/now': 'page-now',
  '/about': 'page-about',
  '/playground': 'page-playground',
  '/playground/aquarium': 'page-playground-aquarium',
  '/playground/bonsai': 'page-playground-bonsai',
  '/playground/pipes': 'page-playground-pipes',
};

const STANDALONE_LAB_ROUTES = [
  '2048',
  'boids',
  'db-sim',
  'jvm-sim',
  'kafka-sim',
  'lb-defense',
  'pathfinding',
  'quiz',
  'spider',
  'terminal',
  'typing',
];

type Url = { loc: string; lastmod?: string; images?: string[] };

const escapeXml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const absoluteUrl = (src: string) =>
  /^https?:\/\//i.test(src) ? src : `${SITE_URL}${src.startsWith('/') ? '' : '/'}${src}`;

const entry = (u: Url): string => {
  const images = (u.images ?? []).map(
    (loc) => `<image:image><image:loc>${escapeXml(loc)}</image:loc></image:image>`
  );
  const imgs = images.length ? `\n${images.map((i) => `    ${i}`).join('\n')}\n  ` : '';
  return `  <url><loc>${escapeXml(`${SITE_URL}${u.loc}`)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}${imgs}</url>`;
};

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

  // ---- image sitemap entries ----
  const imagesByRoute = new Map<string, Set<string>>();
  const addImage = (route: string, src: string | undefined) => {
    if (!src?.trim()) return;
    const set = imagesByRoute.get(route) ?? new Set<string>();
    set.add(absoluteUrl(src.trim()));
    imagesByRoute.set(route, set);
  };
  const ogExists = (name: string) => fs.existsSync(path.join(process.cwd(), 'public', 'og', `${name}.png`));
  const addOg = (route: string, name: string, onlyIfEmpty = false) => {
    if (onlyIfEmpty && imagesByRoute.has(route)) return;
    if (ogExists(name)) addImage(route, `/og/${name}.png`);
  };

  for (const [route, name] of Object.entries(HUB_OG)) addOg(route, name);
  for (const f of FALLBACK_DOTFILES) addOg(`/dotfiles/${f.path}`, 'page-dotfiles');
  for (const t of tags) addOg(`/topics/${slugify(t)}`, 'page-topics');

  addImage('/', '/static/images/mario_coder.webp');
  addImage('/about', '/static/images/avatar.webp');
  for (const project of projectsData as Array<{ imgSrc?: string }>) addImage('/projects', project.imgSrc);

  for (const post of posts) {
    const route = `/blog/${post.id}`;
    addOg(route, post.id);
    addImage(route, post.data.images?.find((src) => src.trim()));
    for (const match of (post.body ?? '').matchAll(/!\[[^\]]*\]\(([^)\s]+)[^)]*\)/g)) {
      if (!match[1].startsWith('data:')) addImage(route, match[1]);
    }
  }
  // The /blog grid renders the first page of post covers as card images.
  for (const post of posts.slice(0, POSTS_PER_PAGE)) {
    addImage('/blog', post.data.images?.find((src) => src.trim()));
  }

  for (const gist of gists) addOg(`/gists/${gist.id}`, `gist-${gist.id}`);
  for (const slug of STANDALONE_LAB_ROUTES) addOg(`/lab/${slug}`, `lab-${slug}`);
  for (const [slug, page] of Object.entries(LAB_TRACK_PAGES)) addOg(`/lab/${slug}`, `lab-${page.lessonId}`);
  for (const mod of CURRICULUM_MODULES) {
    for (const lesson of mod.lessons) addOg(getLessonHref(lesson.id), `lab-${lesson.id}`, true);
  }

  const urlsWithImages = urls.map((u) => {
    const imgs = [...(imagesByRoute.get(u.loc) ?? [])];
    return imgs.length ? { ...u, images: imgs } : u;
  });

  const body =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` +
    urlsWithImages.map(entry).join('\n') +
    `\n</urlset>\n`;
  return new Response(body, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
