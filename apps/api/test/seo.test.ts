import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { env } from '../src/config/env.ts';
import { sequelize } from '../src/database/connection.ts';
import { Catalog, CatalogVersion, MotorcycleCategory, MotorcycleModel, SparePart } from '../src/database/models.ts';
import { renderPage } from '../src/modules/seo/html.ts';
import { describePage } from '../src/modules/seo/pages.ts';
import { loadSettings } from '../src/services/settings.ts';
import { client } from './helpers.ts';

// Nama dan nomor di sini rekaan khusus tes; nama part sengaja berisi upaya XSS.
const TEMPLATE = '<head><title>x</title><meta\n name="description"\n content="y" /></head><body><noscript>JS</noscript></body>';
const EVIL = `BAUT </script><script>alert(1)</script> "$&'`;
const publicId = crypto.randomUUID();
const folder = `catalogs/uji-seo/${publicId}`;
let catalogId: number;

async function reset() {
  await Catalog.update({ currentVersionId: null }, { where: {} });
  for (const t of ['catalog_versions', 'catalogs', 'spare_parts', 'motorcycle_models']) await sequelize.query(`DELETE FROM ${t}`);
}
const render = async (url: string) => {
  const { pathname, searchParams } = new URL(url, env.APP_ORIGIN);
  const page = await describePage(decodeURIComponent(pathname), searchParams);
  return { status: page.status, html: renderPage(TEMPLATE, page, await loadSettings()) };
};

beforeAll(async () => {
  await reset();
  const category = await MotorcycleCategory.findOne({ where: { slug: 'matic' }, rejectOnEmpty: true });
  const model = await MotorcycleModel.create({ name: 'Contoh SEO', slug: 'contoh-seo', modelCode: null, engineCc: null, yearStart: null, yearEnd: null, isActive: true, categoryId: category.id });
  await SparePart.create({ partNumber: 'UJI-000-SE0', partNumberNorm: 'UJI000SE0', name: EVIL, categoryId: null, supersededById: null, isActive: true });
  const catalog = await Catalog.create({ modelId: model.id, title: 'Buku SEO', slug: 'buku-seo', periodStart: null, periodEnd: null, status: 'published', allowDownload: true, publishedAt: new Date() });
  const version = await CatalogVersion.create({ catalogId: catalog.id, versionLabel: 'v1', publicId, originalName: 'uji.pdf', filePath: folder, fileSize: 1, sha256: '0'.repeat(64), pageCount: 3, textStatus: 'native', processStatus: 'ready', uploadedBy: null });
  await catalog.update({ currentVersionId: version.id });
  catalogId = catalog.id;
  const thumbs = join(env.STORAGE_DIR, folder, 'thumbs');
  await mkdir(thumbs, { recursive: true });
  await sharp({ create: { width: 283, height: 400, channels: 3, background: 'red' } }).webp().toFile(join(thumbs, '3.webp'));
});
afterAll(async () => {
  await reset();
  await rm(join(env.STORAGE_DIR, 'catalogs/uji-seo'), { recursive: true, force: true });
});

it('katalog: judul, alamat utama, dan gambar mengikuti halaman yang dibagikan', async () => {
  const { html } = await render('/baca/buku-seo?hal=3');
  expect(html).toContain('<title>Buku SEO, halaman 3 | PART KATALOG HONDA</title>');
  expect(html).toContain(`<link rel="canonical" href="${env.APP_ORIGIN}/baca/buku-seo" />`);
  expect(html).toContain(`<meta property="og:image" content="${env.APP_ORIGIN}/og/katalog/${publicId}/3.jpg" />`);
  expect(html).toContain('"@type":"BreadcrumbList"');
  expect((await render('/baca/buku-seo?hal=99')).html).toContain(`/og/katalog/${publicId}/1.jpg`);
});

it('data tidak bisa menyisipkan kode, dan harga tidak ikut di pratinjau', async () => {
  const { html } = await render('/part/uji-000-se0');
  expect(html).not.toContain('<script>alert');
  expect(html.match(/<\/script>/g)).toHaveLength(1);
  expect(html).toContain('&quot;$&amp;&#39;');
  expect(html).toContain('/part/UJI000SE0"');
  expect(html).not.toMatch(/Rp/);
});

it.each([
  ['/tidak-ada', 404],
  ['/motor/tidak-ada', 404],
  ['/part/TIDAKADA1', 404],
  ['/katalog/tidak-ada', 404],
  ['/constructor', 404],
  ['/katalog/matic/lebih', 404],
  ['/cari', 200],
  ['/admin/harga', 200],
])('%s tidak diindeks', async (path, status) => {
  const page = await render(path);
  expect(page.status).toBe(status);
  expect(page.html).toContain('noindex');
  expect(page.html).not.toContain('canonical');
});

it('sitemap dan robots memuat halaman publik saja', async () => {
  const robots = await client().get('/robots.txt').expect(200);
  expect(robots.text).toContain(`Sitemap: ${env.APP_ORIGIN}/sitemap.xml`);
  expect((await client().get('/sitemap.xml').expect(200)).text).toContain('/sitemap-part-1.xml');
  expect((await client().get('/sitemap-part-1.xml').expect(200)).text).toContain('/part/UJI000SE0</loc>');
  await client().get('/sitemap-part-2.xml').expect(404);
  const pages = async () => (await client().get('/sitemap-halaman.xml').expect(200)).text;
  expect(await pages()).toContain('/baca/buku-seo</loc>');
  await Catalog.update({ status: 'draft' }, { where: { id: catalogId } });
  expect(await pages()).not.toContain('buku-seo');
  expect((await render('/baca/buku-seo')).status).toBe(404);
  await client().get(`/og/katalog/${publicId}/3.jpg`).expect(404);
  await Catalog.update({ status: 'published' }, { where: { id: catalogId } });
});

it('gambar pratinjau berupa JPEG 1200x630', async () => {
  const res = await client().get(`/og/katalog/${publicId}/3.jpg`).expect(200).expect('Content-Type', 'image/jpeg');
  expect(await sharp(res.body as Buffer).metadata()).toMatchObject({ format: 'jpeg', width: 1200, height: 630 });
  await client().get(`/og/katalog/${publicId}/2.jpg`).expect(404);
  await client().get('/og/foto/models/..%2f..%2frahasia.jpg').expect(422);
});
