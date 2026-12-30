import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { type RequestHandler, Router } from 'express';
import sharp from 'sharp';
import { z } from 'zod';
import { env } from '../../config/env.ts';
import { logger } from '../../config/logger.ts';
import { notFound } from '../../middleware/errors.ts';
import { select } from '../../services/db.ts';
import { iconUrl } from '../../services/branding.ts';
import { loadSettings } from '../../services/settings.ts';
import { settingsSchema } from '@pkh/shared';
import { findPublicFile } from '../catalogs/queries.ts';
import { escapeHtml, renderPage } from './html.ts';
import { describePage, plainPage } from './pages.ts';

const IMMUTABLE = 'public, max-age=31536000, immutable';
const PARTS_PER_FILE = 40_000;

/** Gambar pratinjau 1200x630 JPEG, karena sebagian aplikasi pesan tidak menampilkan WebP. */
async function previewImage(path: string) {
  if (!existsSync(path)) throw notFound('Gambar tidak ditemukan');
  const inner = await sharp(path).resize({ width: 1120, height: 590, fit: 'inside' }).toBuffer();
  return sharp({ create: { width: 1200, height: 630, channels: 3, background: '#e4e4e7' } })
    .composite([{ input: inner }])
    .jpeg({ quality: 82 })
    .toBuffer();
}

const xml = (body: string) => `<?xml version="1.0" encoding="UTF-8"?>\n${body}`;
const NS = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
const loc = (path: string) => `<loc>${escapeHtml(env.APP_ORIGIN + path)}</loc>`;
const urlset = (paths: string[]) => xml(`<urlset ${NS}>${paths.map((p) => `<url>${loc(p)}</url>`).join('\n')}</urlset>`);

const ACTIVE_MODELS = 'FROM motorcycle_models m JOIN motorcycle_categories c ON c.id = m.category_id AND c.is_active WHERE m.is_active';

export const seoRoutes = (limit: RequestHandler) =>
  Router()
    // Bila pengindeksan dimatikan, robot tetap boleh membaca halaman supaya menemukan tanda noindex-nya.
    .get('/robots.txt', limit, async (_req, res) => {
      const { searchIndexing } = await loadSettings();
      const rules = 'User-agent: *\nDisallow: /admin\nDisallow: /api/v1/admin\nDisallow: /api/v1/auth\n';
      res.type('text/plain').send(searchIndexing ? `${rules}\nSitemap: ${env.APP_ORIGIN}/sitemap.xml\n` : rules);
    })
    .get('/manifest.webmanifest', async (_req, res) => {
      const { appName, shortName, description, images } = await loadSettings();
      const icon = (size: 192 | 512) => ({ src: iconUrl(images.icon, size), sizes: `${size}x${size}`, type: 'image/png' });
      const manifest = {
        id: '/',
        name: appName,
        short_name: shortName,
        description,
        lang: 'id',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#ffffff',
        categories: ['utilities', 'shopping'],
        icons: [icon(192), icon(512), { ...icon(512), src: iconUrl(images.icon, 'maskable'), purpose: 'maskable' }],
        shortcuts: [
          { name: 'Cari part', url: '/cari' },
          { name: 'Daftar harga', url: '/harga' },
        ],
      };
      res.set('Cache-Control', 'no-cache').type('application/manifest+json').send(JSON.stringify(manifest));
    })
    .get('/sitemap.xml', limit, async (_req, res) => {
      const [row] = await select<{ total: number }>('SELECT COUNT(*) AS total FROM spare_parts WHERE is_active');
      const files = ['/sitemap-halaman.xml', ...Array.from({ length: Math.ceil(row!.total / PARTS_PER_FILE) }, (_, i) => `/sitemap-part-${i + 1}.xml`)];
      res.type('application/xml').send(xml(`<sitemapindex ${NS}>${files.map((f) => `<sitemap>${loc(f)}</sitemap>`).join('')}</sitemapindex>`));
    })
    .get('/sitemap-halaman.xml', limit, async (_req, res) => {
      const rows = await select<{ path: string }>(
        `SELECT CONCAT('/katalog/', slug) AS path FROM motorcycle_categories WHERE is_active
         UNION ALL SELECT CONCAT('/motor/', m.slug) ${ACTIVE_MODELS}
         UNION ALL SELECT CONCAT('/baca/', k.slug) FROM catalogs k JOIN catalog_versions v ON v.id = k.current_version_id AND v.process_status = 'ready'
           WHERE k.status = 'published' AND k.model_id IN (SELECT m.id ${ACTIVE_MODELS})`,
      );
      res.type('application/xml').send(urlset(['/', '/katalog', '/harga', '/tentang', ...rows.map((r) => r.path)]));
    })
    .get('/sitemap-part-:page.xml', limit, async (req, res) => {
      const page = z.coerce.number().int().min(1).max(1000).parse(req.params.page);
      const rows = await select<{ number: string }>('SELECT part_number_norm AS number FROM spare_parts WHERE is_active ORDER BY id LIMIT :limit OFFSET :offset', {
        limit: PARTS_PER_FILE,
        offset: (page - 1) * PARTS_PER_FILE,
      });
      if (!rows.length) throw notFound();
      res.type('application/xml').send(urlset(rows.map((r) => `/part/${r.number}`)));
    })
    .get('/og/katalog/:publicId/:page.jpg', limit, async (req, res) => {
      const { publicId, page } = z.object({ publicId: z.uuid(), page: z.coerce.number().int().positive() }).parse(req.params);
      const file = await findPublicFile(publicId);
      res.set('Cache-Control', IMMUTABLE).type('image/jpeg').send(await previewImage(join(env.STORAGE_DIR, file.filePath, 'thumbs', `${page}.webp`)));
    })
    .get('/og/ikon/:id.jpg', limit, async (req, res) => {
      const { id } = z.object({ id: z.uuid() }).parse(req.params);
      res.set('Cache-Control', IMMUTABLE).type('image/jpeg').send(await previewImage(join(env.STORAGE_DIR, 'images', 'branding', `${id}-512.png`)));
    })
    .get('/og/foto/:folder/:id.jpg', limit, async (req, res) => {
      const { folder, id } = z.object({ folder: z.enum(['models', 'parts']), id: z.uuid() }).parse(req.params);
      res.set('Cache-Control', IMMUTABLE).type('image/jpeg').send(await previewImage(join(env.STORAGE_DIR, 'images', folder, `${id}-1200.webp`)));
    });

const FALLBACK = { ...settingsSchema.parse({}), images: { logo: null, icon: null } };

/** Halaman aplikasi. Bila database terganggu, aplikasi tetap terbuka dan menampilkan pesannya sendiri. */
export const pageRoute = (template: string): RequestHandler => async (req, res) => {
  const { pathname, searchParams } = new URL(req.originalUrl.replace(/^\/+/, '/'), env.APP_ORIGIN);
  let page = res.locals.limited ? plainPage(429) : await describePage(decodeURIComponent(pathname), searchParams).catch((err: unknown) => {
    logger.error({ err, path: pathname }, 'Keterangan halaman gagal disiapkan');
    return plainPage(503);
  });
  const settings = await loadSettings().catch(() => FALLBACK);
  // 503 memberi tahu mesin pencari bahwa ini sementara, sehingga halaman tidak dihapus dari hasil pencarian.
  if (settings.maintenance && !pathname.startsWith('/admin')) page = plainPage(503);
  if (page.status === 503) res.set('Retry-After', '600');
  res.status(page.status).set('Cache-Control', 'no-cache').type('html').send(renderPage(template, page, settings));
};
