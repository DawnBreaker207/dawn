import { Client } from '@notionhq/client';
import { NotionToMarkdown } from 'notion-to-md';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Syncs from Notion to build data (run from repo root):
//   Posts -> data/blog/*.mdx | Projects -> projectsData.json | Timeline -> src/data/timeline.json
// Skipped when the matching env id is missing.

const root = fileURLToPath(new URL('..', import.meta.url));

const loadEnv = () => {
  const file = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([\w.]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
};
loadEnv();

const notion = new Client({ auth: process.env.NOTION_TOKEN });
const n2m = new NotionToMarkdown({ notionClient: notion });

const plainText = (arr) => (arr ?? []).map((t) => t?.plain_text ?? '').join('');
const text = (p) => plainText(p?.rich_text);
const titleText = (p) => plainText(p?.title);
const statusName = (p) => p?.status?.name ?? p?.select?.name ?? '';

const yamlQuote = (v) =>
  `'${String(v ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/'/g, "''")}'`;

// ---------------------------------------------------------------------------
// Shared Notion & image optimization helpers
// ---------------------------------------------------------------------------

async function getDataSourceId(databaseId, label) {
  const db = await notion.databases.retrieve({ database_id: databaseId });
  const sourceId = db.data_sources?.[0]?.id;
  if (!sourceId) {
    console.warn(`[sync-notion] No data source found for ${label} — skipping.`);
    return null;
  }
  return { db, sourceId };
}

async function queryAllPages(sourceId) {
  const results = [];
  let startCursor;
  do {
    const res = await notion.dataSources.query({
      data_source_id: sourceId,
      page_size: 100,
      ...(startCursor ? { start_cursor: startCursor } : {}),
    });
    results.push(...(res.results ?? []));
    startCursor = res.has_more ? res.next_cursor : undefined;
  } while (startCursor);
  return results;
}

let sharpPromise;
async function getSharp() {
  if (!sharpPromise) {
    sharpPromise = import('sharp')
      .then((m) => m.default ?? m)
      .catch(() => null);
  }
  return sharpPromise;
}

const MIME_EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
};

const RASTER_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);

async function optimizeImageBuffer(buffer, ext, maxWidth = 1400) {
  const lower = ext.toLowerCase();
  if (!RASTER_EXTS.has(lower)) return { buffer, ext: lower };

  const sharp = await getSharp();
  if (!sharp) return { buffer, ext: lower };

  try {
    const webp = await sharp(buffer)
      .rotate()
      .resize({ width: maxWidth, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();

    if (lower !== '.webp' || webp.length < buffer.length) {
      return { buffer: webp, ext: '.webp' };
    }
  } catch (e) {
    console.warn(`[sync-notion] Image optimization skipped: ${e.message}`);
  }
  return { buffer, ext: lower };
}

const isNotionSignedUrl = (url) =>
  typeof url === 'string' &&
  (url.includes('prod-files-secure.s3') || (url.includes('amazonaws.com') && url.includes('X-Amz-')));

function sanitizeFileStem(rawName, fallback = 'image') {
  const noExt = rawName.replace(/\.[a-z0-9]+$/i, '');
  const cleaned = noExt.toLowerCase().replace(/[^\w-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return cleaned || fallback;
}

function uniqueStem(stem, usedStems) {
  let candidate = stem;
  let i = 1;
  while (usedStems.has(candidate)) {
    candidate = `${stem}-${i}`;
    i++;
  }
  usedStems.add(candidate);
  return candidate;
}

async function downloadAndSaveImage({ url, outDir, publicPrefix, stem, extHint = '', maxWidth = 1400 }) {
  const resp = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

  const rawBuf = Buffer.from(await resp.arrayBuffer());
  const contentType = resp.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
  const initialExt = extHint || MIME_EXT[contentType] || '.png';
  const { buffer, ext } = await optimizeImageBuffer(rawBuf, initialExt, maxWidth);

  const fileName = `${stem}${ext}`;
  // Create folder lazily so image-less posts never leave empty directories.
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, fileName), buffer);

  return { fileName, publicUrl: `${publicPrefix}/${fileName}` };
}

// ---------------------------------------------------------------------------
// Blog posts
// ---------------------------------------------------------------------------

const sanitizeTitle = (title) =>
  title
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .trim();

function demoteTopHeadings(markdown) {
  // PostLayout already renders the post title as <h1>, so demote top-level headings in MDX body.
  let inFence = false;
  return markdown
    .split('\n')
    .map((line) => {
      if (/^\s*```/.test(line)) inFence = !inFence;
      return !inFence && /^# (?!#)/.test(line) ? `#${line}` : line;
    })
    .join('\n');
}

function extractSummaryFallback(markdown) {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+.*$/gm, ' ')
    .replace(/[`*_~>#]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return '';
  if (plain.length <= 150) return plain;
  return `${plain.slice(0, 147).replace(/\s+\S*$/, '')}...`;
}

function resolveAltText(rawAlt, fallbackTitle) {
  const cleaned = (rawAlt ?? '').replace(/\r?\n/g, ' ').replace(/[\[\]]/g, '').trim();
  // Avoid generic filename-as-alt (e.g. "image.png", "screenshot_...png") for SEO & accessibility.
  if (!cleaned || /\.(png|jpe?g|webp|gif|svg)$/i.test(cleaned)) {
    return `${fallbackTitle} illustration`;
  }
  return cleaned;
}

async function resolveCoverUrl(page, slug, imagesRoot) {
  const cover = page?.cover;
  if (!cover) return '';
  if (cover.type === 'external') return cover.external?.url ?? '';
  if (cover.type !== 'file' || !cover.file?.url) return '';

  const extMatch = decodeURIComponent(cover.file.url.split('?')[0]).match(/\.[a-z0-9]+$/i);
  try {
    const saved = await downloadAndSaveImage({
      url: cover.file.url,
      outDir: path.join(imagesRoot, slug),
      publicPrefix: `/static/images/blog/${slug}`,
      stem: 'cover',
      extHint: extMatch?.[0] ?? '',
      maxWidth: 1600,
    });
    return saved.publicUrl;
  } catch (e) {
    console.warn(`[sync-notion] Failed to download cover for ${slug}: ${e.message}`);
    return '';
  }
}

async function syncBlogs() {
  const databaseId = process.env.BLOGS_DATABASE_ID;
  if (!databaseId) {
    console.warn('[sync-notion] Missing BLOGS_DATABASE_ID — skipping blog sync.');
    return;
  }

  const outputDir = path.join(process.cwd(), 'data/blog');
  const imagesRoot = path.join(process.cwd(), 'public/static/images/blog');

  fs.rmSync(outputDir, { recursive: true, force: true });
  fs.mkdirSync(outputDir, { recursive: true });
  fs.rmSync(imagesRoot, { recursive: true, force: true });
  fs.mkdirSync(imagesRoot, { recursive: true });

  const resolved = await getDataSourceId(databaseId, 'blogs');
  if (!resolved) return;

  const pages = await queryAllPages(resolved.sourceId);

  for (const page of pages) {
    const props = page?.properties ?? {};
    const title = titleText(props['Title']).trim() || page.id;
    const status = statusName(props['Status']);
    const slug = sanitizeTitle(title);
    const filePath = path.join(outputDir, `${slug}.mdx`);

    if (status !== 'Public') {
      fs.rmSync(filePath, { force: true });
      continue;
    }

    const mdBlocks = await n2m.pageToMarkdown(page.id);
    const mdString = n2m.toMarkdownString(mdBlocks);

    let markdown = demoteTopHeadings(mdString.parent ?? '');
    const postImagesDir = path.join(imagesRoot, slug);
    const usedStems = new Set();

    for (const m of [...markdown.matchAll(/!\[([^\]]*)\]\(([^)]+)\)/g)]) {
      const [fullMatch, rawAlt, url] = m;
      if (!isNotionSignedUrl(url)) continue;

      const rawName = decodeURIComponent(url.split('?')[0].split('/').pop() || 'image');
      const extHint = rawName.match(/\.[a-z0-9]+$/i)?.[0] ?? '';
      const stem = uniqueStem(sanitizeFileStem(rawName), usedStems);

      try {
        const saved = await downloadAndSaveImage({
          url,
          outDir: postImagesDir,
          publicPrefix: `/static/images/blog/${slug}`,
          stem,
          extHint,
        });
        const alt = resolveAltText(rawAlt, title);
        markdown = markdown.replace(fullMatch, `![${alt}](${saved.publicUrl})`);
      } catch (e) {
        console.error(`[sync-notion] Failed to download image ${url}:`, e);
      }
    }

    const coverUrl = await resolveCoverUrl(page, slug, imagesRoot);
    const rawSummary = text(props['Summary']).trim();
    const summary =
      rawSummary && rawSummary.toLowerCase() !== 'unknown' ? rawSummary : extractSummaryFallback(markdown);
    const date =
      props['Published Date']?.date?.start ??
      props['Created Date']?.created_time ??
      page.created_time ??
      new Date().toISOString();
    const updated =
      props['Updated Date']?.date?.start ?? page.last_edited_time ?? date;
    const tags = props['Tags']?.multi_select?.map((tag) => tag.name) ?? [];

    const frontmatter = `---
title: ${yamlQuote(title)}
date: '${new Date(date).toISOString().split('T')[0]}'
updated: '${new Date(updated).toISOString().split('T')[0]}'
tags: [${tags.map((t) => yamlQuote(t)).join(', ')}]
draft: false
summary: ${yamlQuote(summary)}
images: [${coverUrl ? yamlQuote(coverUrl) : ''}]
---

`;

    fs.writeFileSync(filePath, frontmatter + markdown.trimStart(), 'utf-8');
    console.log('synced', slug);
  }

  console.log(`Done: ${pages.length} posts processed`);
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

async function syncProjects() {
  const dbId = process.env.PROJECTS_DATABASE_ID;
  if (!dbId) {
    console.warn('[sync-notion] Missing PROJECTS_DATABASE_ID — skipping projects sync.');
    return;
  }

  const resolved = await getDataSourceId(dbId, 'projects');
  if (!resolved) return;

  const pages = await queryAllPages(resolved.sourceId);
  const projectImagesDir = path.join(process.cwd(), 'public', 'static', 'images', 'projects');

  const items = [];
  for (const page of pages) {
    const props = page?.properties ?? {};
    const status = statusName(props['Status']);
    if (status !== 'Public') continue;

    const title = titleText(props['Name']).trim();
    const typeValue = props['Type']?.select?.name ?? '';

    let imgSrc = '';
    if (page.cover?.type === 'external') {
      imgSrc = page.cover.external?.url ?? '';
    } else if (page.cover?.type === 'file' && page.cover.file?.url) {
      try {
        const saved = await downloadAndSaveImage({
          url: page.cover.file.url,
          outDir: projectImagesDir,
          publicPrefix: '/static/images/projects',
          stem: sanitizeTitle(title) || page.id,
          maxWidth: 1200,
        });
        imgSrc = saved.publicUrl;
      } catch (e) {
        console.warn(`[sync-notion] Failed to download project cover ${title}: ${e.message}`);
      }
    }

    items.push({
      type: typeValue.toLowerCase() === 'work' ? 'work' : 'self',
      title,
      description: text(props['Description']),
      imgSrc,
      url: props['URL']?.url ?? '',
      repo: props['Link']?.url ?? '',
      builtWith: props['Build With']?.multi_select?.map((t) => t.name) ?? [],
    });
  }

  const out = path.join(process.cwd(), 'src', 'data', 'projectsData.json');
  fs.writeFileSync(out, JSON.stringify(items, null, 2) + '\n');
  console.log(`✅ Synced ${items.length} projects -> src/data/projectsData.json`);
}

// ---------------------------------------------------------------------------
// Resume timeline
// ---------------------------------------------------------------------------

const LOGO_DIR = path.join(root, 'public', 'static', 'images', 'experiences');
const TIMELINE_OUT = path.join(root, 'src', 'data', 'timeline.json');

// "2022-09-01" -> "Sep 2022"
const fmtMonth = (iso) => {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
};

const dateStart = (p) => (p?.date ? p.date.start : '');
const dateEnd = (p) => (p?.date ? p.date.end : '');

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Notion rich_text array as inline HTML.
const richTextHtml = (p) =>
  (p?.html ?? p?.rich_text ?? [])
    .map((t) => {
      let s = escapeHtml(t.plain_text);
      const { bold, italic, code, strikethrough, underline } = t.annotations ?? {};
      if (code) s = `<code>${s}</code>`;
      if (bold) s = `<strong>${s}</strong>`;
      if (italic) s = `<em>${s}</em>`;
      if (strikethrough) s = `<s>${s}</s>`;
      if (underline) s = `<u>${s}</u>`;
      return t.href ? `<a href="${escapeHtml(t.href)}" target="_blank" rel="noopener">${s}</a>` : s;
    })
    .join('');

// Reuse local logo if the attachment was already downloaded; else fetch & optimize once.
async function resolveLogo(logo) {
  if (!logo?.files?.[0]) return '';
  const url =
    logo.files[0].type === 'file' ? logo.files[0].file?.url : logo.files[0].external?.url;
  if (!url) return '';

  const name = decodeURIComponent(url.split('?')[0].split('/').pop() || '')
    .toLowerCase()
    .replace(/[^\w.-]/g, '_');
  if (!name || !/\.[a-z0-9]+$/i.test(name)) return '';

  const extMatch = name.match(/\.[a-z0-9]+$/i)?.[0] ?? '';
  const stem = name.slice(0, -extMatch.length);
  const localOriginal = path.join(LOGO_DIR, name);
  const localWebp = path.join(LOGO_DIR, `${stem}.webp`);

  if (fs.existsSync(localWebp)) return `/static/images/experiences/${stem}.webp`;
  if (fs.existsSync(localOriginal)) return `/static/images/experiences/${name}`;

  try {
    const saved = await downloadAndSaveImage({
      url,
      outDir: LOGO_DIR,
      publicPrefix: '/static/images/experiences',
      stem,
      extHint: extMatch,
      maxWidth: 256,
    });
    return saved.publicUrl;
  } catch (e) {
    console.warn(`[sync-notion] failed to download logo ${name}: ${e.message}`);
    return '';
  }
}

async function syncTimeline() {
  const dbId = process.env.TIMELINE_DATABASE_ID;
  if (!dbId) {
    console.warn('[sync-notion] Missing TIMELINE_DATABASE_ID — skipping timeline sync.');
    return;
  }

  const resolved = await getDataSourceId(dbId, 'timeline');
  if (!resolved) return;

  const pages = await queryAllPages(resolved.sourceId);

  const items = [];
  for (const page of pages) {
    const props = page.properties ?? {};
    const status = statusName(props['Status']);
    if (status !== 'Public') continue;

    // Details are bulleted/numbered list blocks in the page body.
    const blocks = await notion.blocks.children.list({ block_id: page.id, page_size: 100 });
    const details = [];
    for (const b of blocks.results) {
      if (b.type !== 'bulleted_list_item' && b.type !== 'numbered_list_item') continue;
      const html = richTextHtml(b[b.type]).trim();
      if (html) details.push(html);
    }

    items.push({
      org: text(props['Org']),
      url: text(props['Url']),
      logo: await resolveLogo(props['Logo']),
      start: fmtMonth(dateStart(props['Time'])),
      end: fmtMonth(dateEnd(props['Time'])) || 'Present',
      title: titleText(props['Name']),
      event: text(props['Event']),
      details,
    });
  }

  fs.mkdirSync(path.dirname(TIMELINE_OUT), { recursive: true });
  fs.writeFileSync(TIMELINE_OUT, JSON.stringify({ items, syncedAt: new Date().toISOString() }, null, 2) + '\n');
  console.log(`✅ Synced ${items.length} timeline entries -> src/data/timeline.json`);
}

// ---------------------------------------------------------------------------
// Now page sync from Notion (database-based, mirrors scripts/sync-now.mjs)
// ---------------------------------------------------------------------------
const NOW_OUT = path.join(root, 'src', 'data', 'now.json');

const bodyLines = (blocks) => {
  const out = [];
  for (const b of blocks.results) {
    if (b.type !== 'paragraph' && b.type !== 'bulleted_list_item' && b.type !== 'numbered_list_item') continue;
    for (const seg of plainText(b[b.type].rich_text).split('\n')) {
      const t = seg.replace(/^[-•*]\s*/, '').trim();
      if (t) out.push(t);
    }
  }
  return out;
};

async function syncNow() {
  const dbId = process.env.NOW_DATABASE_ID;
  if (!dbId) {
    console.log('[sync-notion] Missing NOW_DATABASE_ID — keeping local src/data/now.json.');
    return;
  }

  try {
    const previous = fs.existsSync(NOW_OUT) ? JSON.parse(fs.readFileSync(NOW_OUT, 'utf8')) : {};

    const resolved = await getDataSourceId(dbId, 'Now');
    if (!resolved) return;

    const desc = plainText(resolved.db.description);
    const pages = await queryAllPages(resolved.sourceId);

    const out = {
      updatedAt: new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' }),
      location: previous.location ?? 'Hanoi, Vietnam',
      status: desc || previous.status || '',
      currentStatus: [],
      building: [],
      studying: [],
      entertainment: { games: [], music: previous.entertainment?.music ?? '' },
    };

    for (const page of pages) {
      const props = page.properties ?? {};
      const name = titleText(props['Name']).trim();
      const type = props['Type']?.select?.name ?? '';
      const stage = props['Stage']?.select?.name ?? '';
      const status = statusName(props['Status']);
      if (status !== 'Public') continue;

      if (type === 'Status') {
        out.currentStatus.push(...bodyLines(await notion.blocks.children.list({ block_id: page.id, page_size: 100 })));
      } else if (type === 'Building' && stage !== 'Done') {
        const body = bodyLines(await notion.blocks.children.list({ block_id: page.id, page_size: 100 }));
        const propDesc = text(props['Desc']).trim();
        out.building.push({
          title: name,
          tag: (props['Tags']?.multi_select ?? []).map((o) => o.name).join(' '),
          desc: body.length > 0 ? body.join(' ') : propDesc,
        });
      } else if (type === 'Studying' || (type === '' && name === '')) {
        out.studying.push(...bodyLines(await notion.blocks.children.list({ block_id: page.id, page_size: 100 })));
      } else if (type === 'Hobbies') {
        const key = name.toLowerCase();
        const rawBlocks = await notion.blocks.children.list({ block_id: page.id, page_size: 100 });
        const body = bodyLines(rawBlocks);
        if (key.includes('game')) {
          for (const line of body) {
            const i = line.indexOf(':');
            if (i < 0) {
              out.entertainment.games.push({ name: line, detail: '' });
            } else {
              out.entertainment.games.push({ name: line.slice(0, i).trim(), detail: line.slice(i + 1).trim() });
            }
          }
        } else if (key.includes('music')) {
          const musicItems = [];
          for (const b of rawBlocks.results) {
            if (b.type !== 'bulleted_list_item' && b.type !== 'paragraph') continue;
            const t = plainText(b[b.type].rich_text).trim();
            if (!t) continue;
            if (b.has_children) {
              const childBlocks = await notion.blocks.children.list({ block_id: b.id, page_size: 100 });
              const children = childBlocks.results
                .filter((c) => c.type === 'bulleted_list_item' || c.type === 'paragraph')
                .map((c) => plainText(c[c.type].rich_text).trim())
                .filter(Boolean);
              musicItems.push({ label: t, items: children });
            } else {
              musicItems.push(t);
            }
          }
          out.entertainment.music = musicItems;
        }
      } else if (type === 'Downtime') {
        out.entertainment.games.push({ name, detail: text(props['Desc']) });
      }
    }

    fs.writeFileSync(NOW_OUT, JSON.stringify(out, null, 2) + '\n');
    console.log(
      `✅ Synced Now database -> src/data/now.json · ${out.currentStatus.length} status · ` +
        `${out.building.length} building · ${out.studying.length} studying · ${out.entertainment.games.length} games`,
    );
  } catch (e) {
    console.warn(`[sync-notion] Failed to sync Now from Notion: ${e.message}`);
  }
}

await syncBlogs();
await syncProjects();
await syncTimeline();
await syncNow();
