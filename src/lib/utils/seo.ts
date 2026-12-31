import { SITE, SITE_URL } from '@/lib/site';

export const WEBSITE_ID = `${SITE_URL}/#website`;
export const PERSON_ID = `${SITE_URL}/#person`;

export function buildBasePersonSchema(detailed = false): Record<string, unknown> {
  const sameAs = [
    SITE.socialAccounts.github && `https://github.com/${SITE.socialAccounts.github}`,
    SITE.socialAccounts.x && `https://x.com/${SITE.socialAccounts.x}`,
    SITE.socialAccounts.linkedin && `https://www.linkedin.com/in/${SITE.socialAccounts.linkedin}`,
  ].filter(Boolean);

  return {
    '@type': 'Person',
    '@id': PERSON_ID,
    name: SITE.fullName,
    alternateName: 'Dawn',
    url: SITE_URL,
    sameAs,
    ...(detailed
      ? {
          jobTitle: 'Software Engineer',
          knowsAbout: [
            'Java',
            'Spring Boot',
            'TypeScript',
            'Angular',
            'React',
            'PostgreSQL',
            'Distributed Systems',
            'System Architecture',
          ],
          address: {
            '@type': 'PostalAddress',
            addressLocality: 'Hanoi',
            addressCountry: 'Vietnam',
          },
        }
      : {}),
  };
}

export function buildLabAppSchema(opts: {
  title: string;
  description: string;
  slug: string;
  category: string;
  basePath?: string;
}): Record<string, unknown> {
  const base = opts.basePath ?? '/lab';
  const prefix = base === '/playground' ? 'page-playground-' : 'lab-';
  return {
    '@type': 'WebApplication',
    name: opts.title,
    description: opts.description,
    url: `${SITE_URL}${base}/${opts.slug}`,
    image: `${SITE_URL}/og/${prefix}${opts.slug}.png`,
    applicationCategory: opts.category,
    operatingSystem: 'Any',
    browserRequirements: 'Requires JavaScript',
    isPartOf: { '@id': WEBSITE_ID },
    author: { '@id': PERSON_ID },
  };
}

/** Search engines cut titles at about 60 characters and descriptions at about 160. */
const TITLE_LIMIT = 60;
const DESCRIPTION_LIMIT = 160;

/** Shortens text at a word boundary so it ends cleanly instead of mid-word. */
function clipAtWord(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${cut.slice(0, lastSpace > max * 0.6 ? lastSpace : cut.length).replace(/[\s,;:.\-–—&]+$/, '')}…`;
}

/** Shortens a description at a word boundary so the snippet ends cleanly instead of mid-word. */
export function clipDescription(text: string, max = DESCRIPTION_LIMIT): string {
  return clipAtWord(text, max);
}

/** Shortens a page title so `<title> | <siteTitle>` stays within the SERP limit. */
export function clipTitle(name: string, siteTitle: string, max = TITLE_LIMIT): string {
  const tail = ` | ${siteTitle}`.length;
  return clipAtWord(name, Math.max(20, max - tail));
}

/** Pads a very short description so it is worth showing as a snippet. */
export function padDescription(text: string, extra: string, min = 90): string {
  const clean = text.trim();
  if (clean.length >= min) return clean;
  if (!clean) return extra;
  return `${clean}${/[.!?…]$/.test(clean) ? ' ' : '. '}${extra}`;
}

/**
 * `<name> · <suffix>` when the page title (with the ` | Site` tail added by the layout) still fits,
 * else `<name>` clipped at a word boundary to fit within `TITLE_LIMIT`.
 */
export function fitTitle(name: string, suffix: string, siteTitle: string): string {
  const clean = name.replace(/\s+/g, ' ').trim();
  const tail = ` | ${siteTitle}`.length;
  const withSuffix = `${clean} · ${suffix}`;
  if (withSuffix.length + tail <= TITLE_LIMIT) return withSuffix;
  if (clean.length + tail <= TITLE_LIMIT) return clean;
  return clipTitle(clean, siteTitle);
}

/** Title for a lab page. Older titles ended with " · Interactive Visual (Architecture) Lab"; only the name is kept. */
export function labTitle(rawTitle: string, siteTitle: string): string {
  const name = rawTitle.replace(/ · Interactive Visual( Architecture)? Lab$/, '');
  return fitTitle(name, 'Visual Lab', siteTitle);
}

export function labDescription(text: string): string {
  return padDescription(
    text,
    'Interactive step-by-step visual simulation with guided walkthroughs, live state changes, and failure scenarios.',
    140,
  );
}

/** Titles for generated posts whose full title would clip a key term in the 60-char SERP window. */
export const SEO_TITLE_OVERRIDES: Record<string, string> = {
  'chapter-3-down-to-the-metal-understanding-jdbc': 'Chapter 3: Down to the Metal — JDBC',
  'chapter-4-crossing-over-from-backend-to-frontend': 'Chapter 4: Crossing Over — Backend to Frontend',
  'chapter-6-the-real-challenge-reservation-and-redis': 'Chapter 6: Reservation and Redis',
  'chapter-7-looking-forward-refactor-and-redesign': 'Chapter 7: Refactor and Redesign',
  'why-starting-with-microservices-might-be-the-wrong-move': 'Why Starting with Microservices Might Be Wrong',
};

export function blogDescription(summary: string | undefined, title: string): string {
  return padDescription(
    summary ?? '',
    `Engineering notes on ${title} by Tung Anh (Dawn) covering practical backend architecture, Java, Spring Boot, databases, and system design lessons.`,
    140,
  );
}
