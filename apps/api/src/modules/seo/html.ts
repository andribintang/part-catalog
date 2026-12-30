import { iconUrl, logoUrl } from '../../services/branding.ts';
import type { AppSettings } from '../../services/settings.ts';
import { DEFAULT_APP_NAME } from '@pkh/shared';
import { env } from '../../config/env.ts';
import type { PageInfo } from './pages.ts';

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c]!);
const absolute = (path: string) => `${env.APP_ORIGIN}${path}`;

function jsonLd(page: PageInfo, app: string) {
  if (page.canonical === '/') {
    return {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: app,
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

/** Gambar bawaan memuat nama bawaan, jadi tidak dipakai lagi setelah nama atau ikonnya diganti. */
function defaultImage({ appName, images }: AppSettings) {
  if (images.icon) return `/og/ikon/${images.icon}.jpg`;
  return appName === DEFAULT_APP_NAME ? '/og.jpg' : null;
}

function headOf(page: PageInfo, settings: AppSettings) {
  const { appName, images } = settings;
  const always = [
    `<meta name="application-name" content="${escapeHtml(appName)}" />`,
    images.logo && `<meta name="pkh-logo" content="${logoUrl(images.logo)}" />`,
    (!page.canonical || !settings.searchIndexing) && '<meta name="robots" content="noindex" />',
  ];
  if (!page.canonical) return always.filter(Boolean).join('\n    ');
  const image = page.image ?? defaultImage(settings);
  const property = (name: string, content: string) => `<meta property="${name}" content="${escapeHtml(content)}" />`;
  const data = jsonLd(page, appName);
  return [
    ...always,
    `<link rel="canonical" href="${escapeHtml(absolute(page.canonical))}" />`,
    property('og:site_name', appName),
    property('og:type', 'website'),
    property('og:locale', 'id_ID'),
    property('og:title', page.title ?? appName),
    property('og:description', page.description ?? settings.description),
    property('og:url', absolute(page.canonical)),
    property('og:image', absolute(image ?? '/icon-512.png')),
    ...(image ? [property('og:image:width', '1200'), property('og:image:height', '630')] : []),
    '<meta name="twitter:card" content="summary_large_image" />',
    // "<" dikodekan supaya isi data tidak bisa menutup tag script.
    data && `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`,
  ]
    .filter(Boolean)
    .join('\n    ');
}

const summaryOf = (page: PageInfo, { appName, description }: AppSettings) =>
  `<h1>${escapeHtml(page.title ?? appName)}</h1><p>${escapeHtml(page.description ?? description)}</p>` +
  (page.links?.length ? `<ul>${page.links.map((l) => `<li><a href="${escapeHtml(l.path)}">${escapeHtml(l.name)}</a></li>`).join('')}</ul>` : '');

function replaceOnce(html: string, pattern: RegExp, value: string) {
  if (!pattern.test(html)) throw new Error(`index.html tidak memuat ${pattern}`);
  return html.replace(pattern, () => value); // Fungsi: tanda $ di data tidak boleh ditafsirkan.
}

/** Menyisipkan judul, pratinjau tautan, dan ringkasan ke index.html hasil build. */
export function renderPage(template: string, page: PageInfo, settings: AppSettings) {
  const { appName, images } = settings;
  let html = replaceOnce(template, /<title>.*?<\/title>/s, `<title>${escapeHtml(page.title ? `${page.title} | ${appName}` : appName)}</title>`);
  html = replaceOnce(html, /<meta\s+name="description"[^>]*>/, `<meta name="description" content="${escapeHtml(page.description ?? settings.description)}" />`);
  html = replaceOnce(html, /<\/head>/, `  ${headOf(page, settings)}\n  </head>`);
  if (images.icon) {
    html = replaceOnce(html, /<link rel="icon"[^>]*>/, `<link rel="icon" href="${iconUrl(images.icon, 32)}" type="image/png" />`);
    html = replaceOnce(html, /<link rel="apple-touch-icon"[^>]*>/, `<link rel="apple-touch-icon" href="${iconUrl(images.icon, 180)}" />`);
  }
  return page.canonical ? replaceOnce(html, /<noscript>/, `<noscript>${summaryOf(page, settings)}`) : html;
}
