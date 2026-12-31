#!/usr/bin/env node
// Zero-dependency SEO/analytics audit for the built site.
// Usage:
//   node scripts/seo-audit.mjs [distDir] [--json]
// Exits non-zero when a P0 check fails. P1 findings are advisory.
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const jsonMode = args.includes('--json');
const dirArg = args.find((a) => !a.startsWith('--'));
const defaultRoot = fs.existsSync('dist/client') ? 'dist/client' : 'dist';
const absRoot = path.resolve(dirArg || defaultRoot);

if (!fs.existsSync(absRoot)) {
  console.error(`[seo-audit] Build directory not found: ${absRoot}. Run "npm run build" first.`);
  process.exit(2);
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const files = walk(absRoot);
const rel = (p) => path.relative(absRoot, p).split(path.sep).join('/');
const htmlFiles = files.filter((f) => f.endsWith('.html'));
const routeOf = (file) => {
  let r = `/${rel(file)}`;
  if (r.endsWith('/index.html')) r = r.slice(0, -'index.html'.length);
  else if (r === '/index.html') r = '/';
  else r = r.replace(/\.html$/, '');
  if (r.length > 1) r = r.replace(/\/+$/, '');
  return r || '/';
};
const pages = htmlFiles.map((f) => ({ file: f, route: routeOf(f), html: fs.readFileSync(f, 'utf8') }));
const routeSet = new Set(pages.map((p) => p.route));
const assetSet = new Set(files.filter((f) => !f.endsWith('.html')).map((f) => `/${rel(f)}`));

function decode(s) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

const tagRe = (name) => new RegExp(`<${name}\\b(?:[^>"']|"[^"]*"|'[^']*')*>`, 'gi');

function parseAttrs(tag) {
  const attrs = {};
  const body = tag.replace(/^<\s*[^\s/>]+/, '').replace(/\/?>$/, '');
  const re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(body))) attrs[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? '');
  return attrs;
}

function allTags(html, name) {
  const out = [];
  const re = tagRe(name);
  let m;
  while ((m = re.exec(html))) out.push(m[0]);
  return out;
}

function getMeta(html, name) {
  const out = [];
  for (const tag of allTags(html, 'meta')) {
    const a = parseAttrs(tag);
    const n = a.name ?? a.property;
    if (n && n.toLowerCase() === name.toLowerCase()) out.push(a.content ?? '');
  }
  return out;
}

function getLink(html, relName) {
  const out = [];
  for (const tag of allTags(html, 'link')) {
    const a = parseAttrs(tag);
    const relv = a.rel;
    if (relv && relv.toLowerCase().split(/\s+/).includes(relName)) out.push(a.href ?? '');
  }
  return out;
}

function getTitle(html) {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? decode(m[1].trim()) : null;
}

function getH1s(html) {
  const out = [];
  const re = /<h1\b[^>]*>([\s\S]*?)<\/h1>/gi;
  let m;
  while ((m = re.exec(html))) out.push(decode(m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()));
  return out;
}

function visibleText(html, opts = {}) {
  let s = html;
  s = s.replace(/<script\b[\s\S]*?<\/script>/gi, ' ');
  s = s.replace(/<style\b[\s\S]*?<\/style>/gi, ' ');
  s = s.replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ');
  s = s.replace(/<template\b[\s\S]*?<\/template>/gi, ' ');
  s = s.replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ');
  const ex = ['nav', 'header', 'footer', ...(opts.excludeAside ? ['aside'] : [])];
  for (const tag of ex) s = s.replace(new RegExp(`<${tag}\\b[\\s\\S]*?<\\/${tag}>`, 'gi'), ' ');
  s = s.replace(/<!--[\s\S]*?-->/g, ' ');
  s = s.replace(/<[^>]+>/g, ' ');
  s = decode(s);
  return s.replace(/\s+/g, ' ').trim();
}

const wordCount = (t) => (t ? t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length : 0);

// Redirect sources (lab aliases etc.) legitimately canonicalize elsewhere.
let redirectAliases = new Set();
const vercelPath = path.resolve('vercel.json');
let vercelConfig = null;
if (fs.existsSync(vercelPath)) {
  try {
    vercelConfig = JSON.parse(fs.readFileSync(vercelPath, 'utf8'));
    redirectAliases = new Set((vercelConfig.redirects ?? []).map((r) => r.source));
  } catch {
    vercelConfig = null;
  }
}

let envLocal = {};
const envLocalPath = path.resolve('.env.local');
if (fs.existsSync(envLocalPath)) {
  for (const line of fs.readFileSync(envLocalPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([\w.]+)\s*=\s*(.*)\s*$/);
    if (m) envLocal[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const errors = [];
const warnings = [];
const addError = (group, message, detail) => errors.push({ group, message, ...(detail ? { detail } : {}) });
const addWarning = (group, message, detail) => warnings.push({ group, message, ...(detail ? { detail } : {}) });

// ---- link collection ----
const linkOccurrences = new Map();
for (const p of pages) {
  for (const tag of allTags(p.html, 'a')) {
    const raw = (parseAttrs(tag).href ?? '').trim();
    if (!raw.startsWith('/') || raw.startsWith('//')) continue;
    if (!linkOccurrences.has(raw)) linkOccurrences.set(raw, new Set());
    linkOccurrences.get(raw).add(p.route);
  }
}

function normalizeInternal(raw) {
  let s = raw.split('#')[0].split('?')[0];
  if (!s) return null;
  try {
    s = decodeURIComponent(s);
  } catch {
    /* keep raw */
  }
  return s;
}

function resolves(href) {
  const s = normalizeInternal(href);
  if (!s) return { ok: true, kind: 'anchor' };
  if (s === '/') return { ok: routeSet.has('/'), kind: 'page' };
  const noSlash = s.length > 1 ? s.replace(/\/+$/, '') : s;
  if (routeSet.has(noSlash)) {
    return { ok: true, kind: 'page', trailingSlashMismatch: s.length > 1 && s.endsWith('/') };
  }
  if (assetSet.has(s) || assetSet.has(noSlash)) return { ok: true, kind: 'asset' };
  return { ok: false, kind: 'missing' };
}

const brokenLinks = [];
const trailingLinks = [];
for (const [href, pagesSet] of linkOccurrences) {
  const r = resolves(href);
  if (!r.ok) brokenLinks.push({ href, count: pagesSet.size, pages: [...pagesSet].slice(0, 8) });
  else if (r.trailingSlashMismatch) trailingLinks.push({ href, count: pagesSet.size });
}
if (brokenLinks.length) addError('links', `${brokenLinks.length} broken internal link target(s)`, brokenLinks.slice(0, 20));
if (trailingLinks.length) addError('trailingSlash', `${trailingLinks.length} internal link(s) use a trailing slash`, trailingLinks.slice(0, 20));

function checkUrlList(text) {
  const urls = [...text.matchAll(/https:\/\/dawn\.io\.vn(\/[^\s<>)"'\]]*)?/g)].map((m) => m[1] || '/');
  const uniq = [...new Set(urls)];
  const missing = uniq.filter((u) => {
    const s = normalizeInternal(u);
    if (!s) return false;
    if (s.startsWith('/_astro/') || s.startsWith('/static/') || s.startsWith('/og/') || s.startsWith('/assets/')) return false;
    if (s === '/rss.xml' || s === '/sitemap.xml' || s === '/llms.txt' || s === '/gists/rss.xml' || s === '/feed.xml') {
      return !assetSet.has(s);
    }
    const noSlash = s.length > 1 ? s.replace(/\/+$/, '') : s;
    return !routeSet.has(noSlash) && !assetSet.has(s) && !assetSet.has(noSlash);
  });
  return { total: uniq.length, missing };
}

// ---- per-page checks ----
const titles = new Map();
const descs = new Map();
const longTitles = [];
const badSuffixes = [];
const mixedSuffixes = [];
const weakBlogIndex = [];
const missingTitles = [];
const missingDescriptions = [];
const shortDescriptions = [];
const longDescriptions = [];
const duplicateDescriptions = [];
const missingCanonicals = [];
const duplicateCanonicals = [];
const canonicalSlashIssues = [];
const canonicalMismatches = [];
const canonicalAliases = [];
const noindexPages = [];
const h1Issues = [];
const ogIssues = [];
const jsonLdIssues = [];
const imgAltIssues = [];
const umamiPages = [];
const tocRoutes = [];
const tocPagesWithNosnippet = [];
let footerNosnippetPages = 0;
let sidebarNosnippetPages = 0;
const labPages = [];

const KEY_PAGE_ROUTES = ['/', '/blog', '/projects', '/lab', '/gists', '/dotfiles', '/arcade'];
const keyPageDescriptions = [];

for (const p of pages) {
  const title = getTitle(p.html);
  if (!title) {
    missingTitles.push(p.route);
  } else {
    titles.set(title, [...(titles.get(title) ?? []), p.route]);
    if (title.length > 60) longTitles.push({ route: p.route, title, len: title.length });
    if (title !== 'Dawn Blog' && !title.endsWith(' | Dawn Blog')) {
      badSuffixes.push({ route: p.route, title });
    }
    if (/Software Engineer/i.test(title)) mixedSuffixes.push({ route: p.route, title });
    if (p.route === '/blog' && (title.length < 40 || /^Blog\s*\|/i.test(title))) {
      weakBlogIndex.push({ title, len: title.length });
    }
  }

  const desc = getMeta(p.html, 'description')[0] ?? null;
  const isNoindex = /noindex/i.test(getMeta(p.html, 'robots')[0] ?? '');
  if (!desc) missingDescriptions.push(p.route);
  else {
    descs.set(desc, [...(descs.get(desc) ?? []), p.route]);
    if (desc.length < 120 && !isNoindex) shortDescriptions.push({ route: p.route, len: desc.length, desc });
    if (desc.length > 160) longDescriptions.push({ route: p.route, len: desc.length, desc });
    if (KEY_PAGE_ROUTES.includes(p.route)) keyPageDescriptions.push({ route: p.route, len: desc.length, desc });
  }

  const canon = getLink(p.html, 'canonical');
  if (canon.length === 0) missingCanonicals.push(p.route);
  if (canon.length > 1) duplicateCanonicals.push({ route: p.route, canonicals: canon });
  if (canon.length) {
    const c = canon[0];
    if (!c.startsWith('https://dawn.io.vn')) {
      canonicalMismatches.push({ route: p.route, canonical: c });
    } else {
      const pathPart = c.slice('https://dawn.io.vn'.length) || '/';
      if (pathPart !== '/' && pathPart.endsWith('/')) canonicalSlashIssues.push({ route: p.route, canonical: c });
      const target = pathPart.length > 1 ? pathPart.replace(/\/+$/, '') : '/';
      if (target !== p.route) {
        (redirectAliases.has(p.route) ? canonicalAliases : canonicalMismatches).push({
          route: p.route,
          canonical: c,
        });
      }
    }
  }

  const robots = getMeta(p.html, 'robots')[0] ?? '';
  if (/noindex/i.test(robots)) noindexPages.push({ route: p.route, robots });

  for (const prop of ['og:title', 'og:description', 'og:image', 'og:url', 'og:type', 'twitter:card']) {
    const vals = getMeta(p.html, prop);
    if (!vals.length || !vals[0]) (ogIssues[prop] ??= []).push(p.route);
  }

  const h1s = getH1s(p.html);
  if (h1s.length !== 1) h1Issues.push({ route: p.route, count: h1s.length, h1s: h1s.slice(0, 4) });

  const ldRe = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let lm;
  while ((lm = ldRe.exec(p.html))) {
    const raw = lm[1].trim();
    try {
      const parsed = JSON.parse(raw);
      const graph = Array.isArray(parsed) ? parsed : parsed['@graph'] ? parsed['@graph'] : [parsed];
      for (const node of graph) {
        if (!node || typeof node !== 'object') jsonLdIssues.push({ route: p.route, issue: 'non-object node' });
        else if (!node['@type']) jsonLdIssues.push({ route: p.route, issue: 'missing @type' });
      }
    } catch (e) {
      jsonLdIssues.push({ route: p.route, issue: `invalid JSON: ${e.message}` });
    }
  }

  for (const tag of allTags(p.html, 'img')) {
    const a = parseAttrs(tag);
    if (!('alt' in a)) imgAltIssues.push({ route: p.route, tag: tag.slice(0, 120) });
  }

  if (/<footer\b[^>]*data-nosnippet/i.test(p.html)) footerNosnippetPages++;
  if (/<aside\b[^>]*data-nosnippet/i.test(p.html)) sidebarNosnippetPages++;

  const hasToc = /data-toc\b/.test(p.html);
  if (hasToc) {
    tocRoutes.push(p.route);
    if (/<details\b[^>]*data-nosnippet/i.test(p.html)) tocPagesWithNosnippet.push(p.route);
  }

  const umamiTags = [...p.html.matchAll(/<script\b[^>]*src=["']([^"']*(?:stats\/script\.js|umami)[^"']*)["'][^>]*>/gi)].map((m) => m[0]);
  if (umamiTags.length || (p.html.includes('/stats/script.js') && p.html.includes('data-website-id'))) {
    umamiPages.push({ route: p.route, html: p.html, tags: umamiTags });
  }

  if (p.route.startsWith('/lab/')) {
    labPages.push({
      route: p.route,
      wordsMain: wordCount(visibleText(p.html, { excludeAside: true })),
      wordsLiteral: wordCount(visibleText(p.html)),
    });
  }
}

for (const [title, routes] of titles) {
  if (routes.length > 1) addWarning('titles', `duplicate title on ${routes.length} pages: ${title.slice(0, 70)}`, routes.slice(0, 6));
}
for (const [desc, routes] of descs) {
  if (routes.length > 1) duplicateDescriptions.push({ desc: desc.slice(0, 90), count: routes.length, routes: routes.slice(0, 6) });
}

if (missingTitles.length) addError('titles', `${missingTitles.length} page(s) missing <title>`, missingTitles);
if (longTitles.length) addError('titles', `${longTitles.length} title(s) exceed 60 characters`, longTitles);
if (badSuffixes.length) addError('titles', `${badSuffixes.length} title(s) do not use the "| Dawn Blog" suffix`, badSuffixes);
if (mixedSuffixes.length) addError('titles', `${mixedSuffixes.length} title(s) still contain "Software Engineer"`, mixedSuffixes);
if (weakBlogIndex.length) addError('titles', '/blog title is too weak or short', weakBlogIndex);

if (missingDescriptions.length) addError('metaDescription', `${missingDescriptions.length} page(s) missing meta description`, missingDescriptions);
if (longDescriptions.length) addError('metaDescription', `${longDescriptions.length} meta description(s) exceed 160 characters`, longDescriptions);
if (duplicateDescriptions.length) addError('metaDescription', `${duplicateDescriptions.length} duplicate meta description group(s)`, duplicateDescriptions);
const badKeyDescriptions = keyPageDescriptions.filter((d) => d.len < 140 || d.len > 160);
if (badKeyDescriptions.length) addError('metaDescription', 'key landing page description(s) outside 140-160 chars', badKeyDescriptions);
if (shortDescriptions.length) addWarning('metaDescription', `${shortDescriptions.length} page(s) have descriptions shorter than 120 chars`, shortDescriptions.slice(0, 15));

if (missingCanonicals.length) addError('canonical', `${missingCanonicals.length} page(s) missing canonical`, missingCanonicals);
if (duplicateCanonicals.length) addError('canonical', `${duplicateCanonicals.length} page(s) have duplicate canonicals`, duplicateCanonicals);
if (canonicalSlashIssues.length) addError('canonical', `${canonicalSlashIssues.length} canonical URL(s) end with a slash`, canonicalSlashIssues);
if (canonicalMismatches.length) addError('canonical', `${canonicalMismatches.length} unexpected canonical mismatch(es)`, canonicalMismatches.slice(0, 20));

if (Object.keys(ogIssues).length) addError('hygiene', 'missing Open Graph / Twitter meta tags', ogIssues);
if (h1Issues.length) addError('hygiene', `${h1Issues.length} page(s) do not have exactly one H1`, h1Issues.slice(0, 20));
if (jsonLdIssues.length) addError('hygiene', `${jsonLdIssues.length} invalid JSON-LD issue(s)`, jsonLdIssues.slice(0, 20));
if (imgAltIssues.length) addError('hygiene', `${imgAltIssues.length} image(s) missing alt attribute`, imgAltIssues.slice(0, 20));

if (footerNosnippetPages !== pages.length) {
  addError('snippetNoise', `footer data-nosnippet present on ${footerNosnippetPages}/${pages.length} pages`);
}
if (sidebarNosnippetPages !== pages.length) {
  addError('snippetNoise', `sidebar data-nosnippet present on ${sidebarNosnippetPages}/${pages.length} pages`);
}
if (tocPagesWithNosnippet.length !== tocRoutes.length) {
  addError('snippetNoise', `TOC data-nosnippet present on ${tocPagesWithNosnippet.length}/${tocRoutes.length} TOC pages`);
}

// ---- sitemap / llms ----
let sitemap = null;
const sitemapPath = path.join(absRoot, 'sitemap.xml');
if (fs.existsSync(sitemapPath)) {
  const xml = fs.readFileSync(sitemapPath, 'utf8');
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const slashLocs = locs.filter((l) => l !== 'https://dawn.io.vn/' && l.endsWith('/'));
  const missingLocs = locs
    .map((l) => l.replace('https://dawn.io.vn', ''))
    .filter((r) => !routeSet.has(r.length > 1 ? r.replace(/\/+$/, '') : r));
  const sitemapRoutes = new Set(
    locs.map((l) => l.replace('https://dawn.io.vn', '')).map((r) => (r.length > 1 ? r.replace(/\/+$/, '') : r))
  );
  const aliasRoutes = new Set(canonicalAliases.map((a) => a.route));
  const indexableRoutes = pages
    .filter((p) => !noindexPages.some((n) => n.route === p.route) && !aliasRoutes.has(p.route))
    .map((p) => p.route);
  const notInSitemap = indexableRoutes.filter((r) => !sitemapRoutes.has(r));
  const imageLocs = [...xml.matchAll(/<image:loc>([^<]+)<\/image:loc>/g)].map((m) => m[1]);
  const badImageLocs = imageLocs.filter((l) => !/^https?:\/\//i.test(l));
  const missingLocalImages = imageLocs
    .filter((l) => l.startsWith('https://dawn.io.vn/'))
    .map((l) => l.replace('https://dawn.io.vn', ''))
    .filter((p) => !assetSet.has(decodeURIComponent(p)));
  sitemap = { total: locs.length, imageCount: imageLocs.length, slashLocs, missingLocs, notInSitemap };
  if (slashLocs.length) addError('trailingSlash', `${slashLocs.length} sitemap URL(s) end with a slash`, slashLocs.slice(0, 20));
  if (missingLocs.length) addError('links', `${missingLocs.length} sitemap URL(s) do not match a built page`, missingLocs.slice(0, 20));
  if (badImageLocs.length) addError('links', `${badImageLocs.length} image sitemap URL(s) are not absolute`, badImageLocs.slice(0, 20));
  if (missingLocalImages.length) addError('links', `${missingLocalImages.length} local image sitemap file(s) are missing`, missingLocalImages.slice(0, 20));
  if (notInSitemap.length) addWarning('gsc', `${notInSitemap.length} indexable page(s) missing from sitemap`, notInSitemap.slice(0, 20));
} else {
  addError('links', 'sitemap.xml is missing from build output');
}

let llms = null;
const llmsPath = path.join(absRoot, 'llms.txt');
if (fs.existsSync(llmsPath)) {
  llms = checkUrlList(fs.readFileSync(llmsPath, 'utf8'));
  if (llms.missing.length) addError('links', `${llms.missing.length} missing URL(s) in llms.txt`, llms.missing.slice(0, 20));
}

// ---- project descriptions ----
let projectsInfo = null;
const projectsPage = pages.find((p) => p.route === '/projects');
if (projectsPage) {
  const html = projectsPage.html;
  const noDescCount = (html.match(/No description provided yet\./g) || []).length;
  const descriptions = [...html.matchAll(/<p class="m-0 line-clamp-3[^"]*">([\s\S]*?)<\/p>/gi)].map((m) =>
    decode(m[1].replace(/<[^>]+>/g, '')).trim()
  );
  const titlesOnPage = [
    ...new Set(
      [...html.matchAll(/<h3 class="m-0 truncate text-\[17px\][^>]*>\s*([^<]+?)\s*<\/h3>/g)].map((m) =>
        decode(m[1]).trim()
      )
    ),
  ];
  projectsInfo = {
    cardCount: descriptions.length,
    titles: titlesOnPage,
    descriptions,
    fallbackCount: noDescCount,
  };
  if (noDescCount) addError('projects', `"No description provided yet." still appears ${noDescCount} time(s) on /projects`);
  if (descriptions.some((d) => !d)) addError('projects', 'one or more project cards have an empty description');
} else {
  addError('projects', '/projects page is missing from build output');
}

// ---- Umami / analytics ----
const umamiId = process.env.UMAMI_WEBSITE_ID || envLocal.UMAMI_WEBSITE_ID || '';
const allTextFiles = files.filter((f) => /\.(html|js|mjs|json)$/i.test(f));
const builtText = allTextFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
const firstUmami = umamiPages[0]?.html ?? '';
const hasBotFilter = /navigator\.webdriver/.test(firstUmami) && /bot\|crawler\|spider\|headless/.test(firstUmami);
const hasDataHostUrl = /data-host-url/.test(firstUmami) && /['"]\/stats['"]/.test(firstUmami);
const hasStatsProxy =
  /\/stats\/:match\*/.test(JSON.stringify(vercelConfig?.rewrites ?? [])) &&
  /analytics\.dawn\.io\.vn/.test(JSON.stringify(vercelConfig?.rewrites ?? []));
const hasEngagedRead = /\bengaged-read\b/.test(builtText);
const externalUmami = umamiPages.filter((u) => u.tags.some((t) => /analytics\.(umami\.is|dawn\.io\.vn)/.test(t)));

if (umamiId) {
  if (umamiPages.length !== pages.length) {
    addError('umami', `Umami loader present on ${umamiPages.length}/${pages.length} pages`);
  }
  if (externalUmami.length) {
    addError('umami', `${externalUmami.length} page(s) load Umami from an external host`, externalUmami.slice(0, 10).map((u) => u.route));
  }
  if (!hasBotFilter) addError('umami', 'Umami loader is missing the webdriver / bot user-agent filter');
  if (!hasDataHostUrl) addError('umami', 'Umami loader is missing data-host-url="/stats"');
  if (!hasStatsProxy) addError('umami', 'vercel.json is missing the /stats/:match* proxy rewrite');
  if (!hasEngagedRead) addError('umami', 'engaged-read custom event was not found in the built JS/HTML');
} else {
  addWarning('umami', 'UMAMI_WEBSITE_ID not set; analytics checks skipped');
}

// ---- thin labs ----
const thinLabs = labPages
  .filter((l) => l.wordsMain < 150)
  .sort((a, b) => a.wordsMain - b.wordsMain)
  .map((l) => ({ route: l.route, wordsMain: l.wordsMain, wordsLiteral: l.wordsLiteral }));
if (thinLabs.length) addWarning('labs', `${thinLabs.length} /lab/* page(s) have <150 main-content words`, thinLabs);

const report = {
  ok: errors.length === 0,
  scanned: { root: absRoot, htmlPages: pages.length, totalFiles: files.length },
  summary: {
    errors: errors.length,
    warnings: warnings.length,
    longTitles: longTitles.length,
    duplicateDescriptions: duplicateDescriptions.length,
    shortDescriptions: shortDescriptions.length,
    brokenLinks: brokenLinks.length,
    trailingSlashLinks: trailingLinks.length,
    noindexPages: noindexPages.length,
    thinLabs: thinLabs.length,
    umamiLoaderPages: umamiPages.length,
    expectedRedirectAliases: canonicalAliases.length,
  },
  errors,
  warnings,
  details: {
    titles: { long: longTitles, mixedSuffix: mixedSuffixes, weakBlogIndex, unique: titles.size },
    metaDescription: {
      missing: missingDescriptions,
      long: longDescriptions,
      duplicates: duplicateDescriptions,
      keyPages: keyPageDescriptions,
      shortCount: shortDescriptions.length,
      minLen: Math.min(...pages.map((p) => (getMeta(p.html, 'description')[0] ?? '').length)),
      maxLen: Math.max(...pages.map((p) => (getMeta(p.html, 'description')[0] ?? '').length)),
    },
    snippetNoise: {
      footerNosnippetPages,
      sidebarNosnippetPages,
      tocPages: tocRoutes.length,
      tocPagesWithNosnippet: tocPagesWithNosnippet.length,
      anyDataNosnippet: /data-nosnippet/i.test(builtText),
    },
    projects: projectsInfo,
    canonical: {
      missing: missingCanonicals,
      slashIssues: canonicalSlashIssues,
      mismatches: canonicalMismatches,
      expectedAliases: canonicalAliases,
    },
    trailingSlash: { sitemap, internalTrailingSlashLinks: trailingLinks },
    gsc: { brokenLinks, noindexPages, llms },
    umami: {
      websiteIdConfigured: Boolean(umamiId),
      loaderPages: umamiPages.length,
      hasBotFilter,
      hasDataHostUrl,
      hasStatsProxy,
      hasEngagedRead,
      externalScriptTags: externalUmami.length,
    },
    hygiene: { h1Issues, ogIssues, jsonLdIssueCount: jsonLdIssues.length, jsonLdIssues, imgAltIssueCount: imgAltIssues.length },
    labs: { count: labPages.length, thinUnder150Main: thinLabs },
  },
};

if (jsonMode) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`SEO audit: ${report.scanned.htmlPages} HTML pages (${report.scanned.totalFiles} files) in ${rel(absRoot) || '.'}`);
  if (errors.length) {
    console.log(`\nP0 failures (${errors.length}):`);
    for (const e of errors) {
      console.log(`  - [${e.group}] ${e.message}`);
      if (e.detail) console.log(`      ${JSON.stringify(e.detail).slice(0, 300)}`);
    }
  } else {
    console.log('\nP0 checks: PASS (0 errors)');
  }
  if (warnings.length) {
    console.log(`\nP1 advisories (${warnings.length}):`);
    for (const w of warnings) {
      console.log(`  - [${w.group}] ${w.message}`);
      if (w.group === 'labs' && Array.isArray(w.detail)) {
        for (const l of w.detail) console.log(`      ${l.route}: ${l.wordsMain} words`);
      }
    }
  }
  console.log(
    `\nKey metrics: titles>60=${longTitles.length}, dupDesc=${duplicateDescriptions.length}, shortDesc=${shortDescriptions.length}, brokenLinks=${brokenLinks.length}, slashLinks=${trailingLinks.length}, noindex=${noindexPages.length}, thinLabs=${thinLabs.length}, umamiPages=${umamiPages.length}, images=${sitemap?.imageCount ?? 0}, expectedAliases=${canonicalAliases.length}`
  );
}
process.exit(errors.length ? 1 : 0);
