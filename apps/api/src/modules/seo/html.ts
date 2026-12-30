import { env } from '../../config/env.ts';
import type { PageInfo } from './pages.ts';

const APP = 'PART KATALOG HONDA';
const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c]!);
const absolute = (path: string) => `${env.APP_ORIGIN}${path}`;

function jsonLd(page: PageInfo) {
  if (page.canonical === '/') {
    return {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: APP,
      url: absolute('/'),
      potentialAction: { '@type': 'SearchAction', target: `${absolute('/cari')}?q={search_term_string}`, 'query-input': 'required name=search_term_string' },
    };
  }
  if (!page.breadcrumbs) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: page.breadcrumbs.map((b, i) => ({ '@type': 'ListItem', position: i + 1, name: b.name, item: absolute(b.path) })),
  };
}

function headOf(page: PageInfo) {
  if (!page.canonical) return '<meta name="robots" content="noindex" />';
  const property = (name: string, content: string) => `<meta property="${name}" content="${escapeHtml(content)}" />`;
  const data = jsonLd(page);
  return [
    `<link rel="canonical" href="${escapeHtml(absolute(page.canonical))}" />`,
    property('og:site_name', APP),
    property('og:type', 'website'),
    property('og:locale', 'id_ID'),
    property('og:title', page.title ?? APP),
    property('og:description', page.description),
    property('og:url', absolute(page.canonical)),
    property('og:image', absolute(page.image ?? '/og.jpg')),
    property('og:image:width', '1200'),
    property('og:image:height', '630'),
    '<meta name="twitter:card" content="summary_large_image" />',
    // "<" dikodekan supaya isi data tidak bisa menutup tag script.
    data && `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`,
  ]
    .filter(Boolean)
    .join('\n    ');
}

const summaryOf = (page: PageInfo) =>
  `<h1>${escapeHtml(page.title ?? APP)}</h1><p>${escapeHtml(page.description)}</p>` +
  (page.links?.length ? `<ul>${page.links.map((l) => `<li><a href="${escapeHtml(l.path)}">${escapeHtml(l.name)}</a></li>`).join('')}</ul>` : '');

function replaceOnce(html: string, pattern: RegExp, value: string) {
  if (!pattern.test(html)) throw new Error(`index.html tidak memuat ${pattern}`);
  return html.replace(pattern, () => value); // Fungsi: tanda $ di data tidak boleh ditafsirkan.
}

/** Menyisipkan judul, pratinjau tautan, dan ringkasan ke index.html hasil build. */
export function renderPage(template: string, page: PageInfo) {
  let html = replaceOnce(template, /<title>.*?<\/title>/s, `<title>${escapeHtml(page.title ? `${page.title} | ${APP}` : APP)}</title>`);
  html = replaceOnce(html, /<meta\s+name="description"[^>]*>/, `<meta name="description" content="${escapeHtml(page.description)}" />`);
  html = replaceOnce(html, /<\/head>/, `  ${headOf(page)}\n  </head>`);
  return page.canonical ? replaceOnce(html, /<noscript>/, `<noscript>${summaryOf(page)}`) : html;
}
