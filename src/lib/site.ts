export const GITHUB_USERNAME = 'DawnBreaker207';
const GITHUB_OWNER = 'DawnBreaker207';
const GITHUB_REPO = 'dawn';
export const GITHUB_REPO_PATH = `${GITHUB_OWNER}/${GITHUB_REPO}`;
export const DOTFILES_REPO = `${GITHUB_OWNER}/dotfiles`;
export const HOST = 'dawn';

export interface SiteVersion {
  branch: string;
  label: string;
  href: string;
  current?: boolean;
}

export const CURRENT_BRANCH = 'main';

export const SITE_VERSIONS: SiteVersion[] = [
  { branch: 'main', label: 'Astro × npm', href: '/', current: true },
  { branch: 'v1', label: 'Next.js 15 × npm', href: 'https://v1.dawn.io.vn' },
];

export interface Tab {
  id: string;
  label: string;
  path: string;
}

/** Standalone toys and games, in sidebar order. Their file is `<slug>.play` in both the sidebar and the tab bar. */
export const PLAYGROUND_SLUGS = [
  'typing',
  'quiz',
  'lb-defense',
  'kafka-sim',
  'jvm-sim',
  'db-sim',
  '2048',
  'terminal',
  'pathfinding',
  'spider',
  'boids',
] as const;

export function tabsFor(pathname: string) {
  if (pathname === '/' || pathname === '') return [{ id: 'README', label: 'README.md', path: '/' }];
  const slug = pathname.match(/^\/blog\/([^/]+)/)?.[1];
  if (slug) return [{ id: slug, label: `${slug}.mdx`, path: `/blog/${slug}` }];
  if (pathname.startsWith('/blog')) return [{ id: 'blog', label: 'blog.astro', path: '/blog' }];
  if (pathname.startsWith('/projects')) return [{ id: 'projects', label: 'projects.astro', path: '/projects' }];
  if (pathname.startsWith('/about')) return [{ id: 'about', label: 'about.md', path: '/about' }];
  if (pathname.startsWith('/now')) return [{ id: 'now', label: 'now.md', path: '/now' }];
  if (pathname.startsWith('/help')) return [{ id: 'help', label: 'help.md', path: '/help' }];
  if (pathname.startsWith('/topics')) return [{ id: 'topics', label: 'topics.astro', path: '/topics' }];
  if (pathname.startsWith('/arcade')) return [{ id: 'arcade', label: 'arcade.astro', path: '/arcade' }];
  if (pathname.startsWith('/heatmap')) return [{ id: 'heatmap', label: 'heatmap.astro', path: '/heatmap' }];
  if (pathname.startsWith('/tokens')) return [{ id: 'tokens', label: 'tokens.astro', path: '/tokens' }];
  if (pathname.startsWith('/guestbook')) return [{ id: 'guestbook', label: 'guestbook.md', path: '/guestbook' }];
  if (pathname.startsWith('/books')) return [{ id: 'books', label: 'books.astro', path: '/books' }];
  if (pathname.startsWith('/gists')) {
    const gist = pathname.match(/^\/gists\/([^/]+)/)?.[1];
    if (gist) return [{ id: gist, label: `${gist}.mdx`, path: `/gists/${gist}` }];
    return [{ id: 'gists', label: 'gists.mdx', path: '/gists' }];
  }
  if (pathname.startsWith('/dotfiles')) {
    const rest = pathname.slice('/dotfiles'.length).replace(/^\/+/, '');
    if (rest) {
      const name = rest.split('/').pop() || rest;
      return [{ id: `dotfile-${rest}`, label: name, path: `/dotfiles/${rest}` }];
    }
    return [{ id: 'dotfiles', label: 'dotfiles', path: '/dotfiles' }];
  }
  if (pathname.startsWith('/playground')) {
    const toy = pathname.match(/^\/playground\/([^/]+)/)?.[1];
    if (toy) return [{ id: toy, label: `${toy}.play`, path: `/playground/${toy}` }];
    return [{ id: 'playground', label: 'playground.astro', path: '/playground' }];
  }
  if (pathname.startsWith('/lab')) {
    const exp = pathname.match(/^\/lab\/([^/]+)/)?.[1];
    if (exp) {
      const isArch = ['request-lifecycle', 'aws-cloud', 'microservices'].includes(exp);
      if (isArch) {
        return [{ id: exp, label: `${exp}.arch`, path: `/lab/${exp}` }];
      }
      if (exp === 'sql') {
        return [{ id: 'sql', label: 'explain-query.sql', path: '/lab/sql' }];
      }
      if (exp === 'java') {
        return [{ id: 'java', label: 'concurrency-jvm.java', path: '/lab/java' }];
      }
      if ((PLAYGROUND_SLUGS as readonly string[]).includes(exp)) {
        return [{ id: exp, label: `${exp}.play`, path: `/lab/${exp}` }];
      }
      return [{ id: exp, label: `${exp}.lab`, path: `/lab/${exp}` }];
    }
    return [{ id: 'lab', label: 'labs.workspace', path: '/lab' }];
  }
  return [];
}

/* ---- Site metadata ---- */
export const SITE = {
  title: 'Dawn Blog',
  fullName: 'Tung Anh Ngo',
  author: 'Tung Anh',
  headerTitle: 'Dawn Blog',
  description: 'Engineering blog and interactive 2.5D architecture workbench of Tung Anh (Dawn), exploring Java, Spring Boot, TypeScript, PostgreSQL, and distributed systems.',
  language: 'en-us',
  theme: 'system',
  siteUrl: 'https://dawn.io.vn',
  siteRepo: 'https://github.com/DawnBreaker207/dawn',
  socialBanner: '/static/images/twitter-card.png',
  email: 'contact@dawn.io.vn',
  github: 'https://github.com/DawnBreaker207',
  x: 'https://twitter.com/DawnBreaker207',
  facebook: 'https://facebook.com/tunganh207',
  linkedin: 'https://www.linkedin.com/in/tunganh207',
  locale: 'en-US',
  stickyNav: false,
  socialAccounts: {
    github: 'DawnBreaker207',
    linkedin: 'tunganh207',
    x: 'DawnBreaker207',
  },
  analytics: {
    umamiSharedUrl: (import.meta.env.SHARED_URL as string) || undefined,
    umamiWebsiteId: (import.meta.env.UMAMI_WEBSITE_ID as string) || undefined,
  },
  comments: {
    provider: 'giscus' as const,
    giscusConfig: {
      repo: (import.meta.env.PUBLIC_GISCUS_REPO as string) || '',
      repositoryId: (import.meta.env.PUBLIC_GISCUS_REPOSITORY_ID as string) || '',
      category: (import.meta.env.PUBLIC_GISCUS_CATEGORY as string) || '',
      categoryId: (import.meta.env.PUBLIC_GISCUS_CATEGORY_ID as string) || '',
      mapping: 'title' as const,
      reactions: '1',
      metadata: '0',
      theme: 'light',
      darkTheme: 'transparent_dark',
    },
  },
} as const;

export default SITE;

export const SITE_URL =
  (import.meta.env.PUBLIC_SITE_URL as string)?.replace(/\/+$/, '') || SITE.siteUrl;

export const GISCUS_ENABLED = Boolean(
  SITE.comments.giscusConfig.repo &&
    SITE.comments.giscusConfig.repositoryId &&
    SITE.comments.giscusConfig.category &&
    SITE.comments.giscusConfig.categoryId
);

/* ---- Date formatting (en-US long date) ---- */
const dateFormatter = new Intl.DateTimeFormat(SITE.locale, {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
});

export function formatDate(date: Date | string): string {
  return dateFormatter.format(new Date(date));
}