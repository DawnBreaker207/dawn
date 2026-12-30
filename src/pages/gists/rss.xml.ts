import { getCollection } from 'astro:content';
import markdownIt from 'markdown-it';
import { SITE, SITE_URL } from '@/lib/site';
import type { APIRoute } from 'astro';

export const prerender = true;

const md = new markdownIt({ html: true, linkify: true });
const esc = (s: string): string =>
  s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);

export const GET: APIRoute = async () => {
  const gists = (await getCollection('gists')).sort(
    (a, b) => b.data.date.getTime() - a.data.date.getTime()
  );

  const items = gists
    .map((g) => {
      const link = `${SITE_URL}/gists/${g.id}`;
      const body = (g.body ?? '').trim();
      const html = body ? md.render(body).trim() : '';
      return [
        '    <item>',
        `      <title>${esc(g.data.title)}</title>`,
        `      <link>${link}</link>`,
        `      <guid isPermaLink="true">${link}</guid>`,
        `      <pubDate>${g.data.date.toUTCString()}</pubDate>`,
        `      <category>${esc(g.data.lang)}</category>`,
        html
          ? `      <description><![CDATA[${html.replace(/]]>/g, ']]]]><![CDATA[>')}]]></description>`
          : `      <description>${esc(g.data.summary)}</description>`,
        '    </item>',
      ].join('\n');
    })
    .join('\n');

  const body =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n` +
    `  <channel>\n` +
    `    <title>${esc(`${SITE.title} — Snippets`)}</title>\n` +
    `    <link>${SITE_URL}/gists</link>\n` +
    `    <atom:link href="${SITE_URL}/gists/rss.xml" rel="self" type="application/rss+xml" />\n` +
    `    <description>Working engineering snippets covering Java, Go, PostgreSQL, Redis, Angular, Docker, Git, WSL2, and AI agent guardrails.</description>\n` +
    `    <language>en-us</language>\n` +
    `    <managingEditor>${SITE.email} (${SITE.author})</managingEditor>\n` +
    `    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>\n` +
    items +
    `\n  </channel>\n` +
    `</rss>\n`;

  return new Response(body, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
