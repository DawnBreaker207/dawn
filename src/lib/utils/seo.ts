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
  return padDescription(text, 'Step-by-step interactive 2.5D architecture simulation.');
}

export function blogDescription(summary: string | undefined, title: string): string {
  return padDescription(
    summary ?? '',
    `Engineering notes on ${title} by Tung Anh (Dawn).`,
  );
}
