import { mkdirSync } from 'node:fs';
import { adminCatalogQuerySchema, idParamSchema, pageSearchSchema, publicCatalogQuerySchema, slugParamSchema } from '@pkh/shared';
import { type Request, type RequestHandler, Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { requirePermission } from '../../middleware/auth.ts';
import { AppError } from '../../middleware/errors.ts';
import { photoUpload } from '../../middleware/photo-upload.ts';
import { UPLOAD_TMP, sendStored } from '../../services/catalog-files.ts';
import { uploadMaxMb } from '../../services/settings.ts';
import * as queries from './queries.ts';
import * as service from './service.ts';

const idOf = (req: Request) => idParamSchema.parse(req.params).id;
const versionParams = z.object({ id: z.coerce.number().int().positive(), versionId: z.coerce.number().int().positive() });
const pageParam = z.coerce.number().int().positive().max(100_000);

mkdirSync(UPLOAD_TMP, { recursive: true });
const pdfUpload: RequestHandler = async (req, res, next) => {
  const fileSize = (await uploadMaxMb()) * 1024 * 1024;
  multer({ dest: UPLOAD_TMP, limits: { fileSize, files: 1, fields: 1, fieldSize: 1000 } }).single('file')(req, res, next);
};

// Yang diindeks mesin pencari adalah halaman bacanya; alamat file berganti setiap versi baru.
const PDF = { 'Content-Type': 'application/pdf', 'X-Robots-Tag': 'noindex' };
const WEBP = { 'Content-Type': 'image/webp' };
/** Alamat memuat ID versi dan isinya tidak pernah berubah. */
const IMMUTABLE = { 'Cache-Control': 'public, max-age=31536000, immutable' };
const PRIVATE = { 'Cache-Control': 'private, no-cache' };

export const catalogPublicRoutes = Router()
  .get('/catalogs', async (req, res) => {
    res.json(await queries.listPublicCatalogs(publicCatalogQuerySchema.parse(req.query)));
  })
  .get('/catalogs/:slug', async (req, res) => {
    res.json({ data: await queries.getPublicCatalog(slugParamSchema.parse(req.params).slug) });
  })
  .get('/catalogs/:slug/search', async (req, res) => {
    const { slug } = slugParamSchema.parse(req.params);
    res.json({ data: await queries.searchPublicCatalog(slug, pageSearchSchema.parse(req.query).q) });
  })
  .get('/catalogs/:slug/spots', async (req, res) => {
    res.json({ data: await queries.publicSpots(slugParamSchema.parse(req.params).slug) });
  })
  .get('/catalogs/:slug/pages/:page/parts', async (req, res) => {
    res.json({ data: await queries.publicPageParts(slugParamSchema.parse(req.params).slug, pageParam.parse(req.params.page)) });
  });

/** Dipasang terpisah dari API lain: satu katalog bisa meminta ratusan potongan dan thumbnail. */
export const catalogFileRoutes = Router()
  .get('/catalogs/:publicId.pdf', async (req, res) => {
    const file = await queries.findPublicFile(z.uuid().parse(req.params.publicId));
    const headers: Record<string, string> = { ...PDF, ...IMMUTABLE };
    if (req.query.unduh !== undefined) {
      if (!file.allowDownload) throw new AppError(403, 'DOWNLOAD_DISABLED', 'Unduhan katalog ini tidak tersedia');
      headers['Content-Disposition'] = `attachment; filename="${file.slug}.pdf"`;
      headers['Cache-Control'] = 'no-cache';
    }
    sendStored(res, `${file.filePath}/document.pdf`, headers);
  })
  .get('/catalogs/:publicId/thumbs/:page.webp', async (req, res) => {
    const file = await queries.findPublicFile(z.uuid().parse(req.params.publicId));
    sendStored(res, `${file.filePath}/thumbs/${pageParam.parse(req.params.page)}.webp`, { ...WEBP, ...IMMUTABLE });
  });

const view = requirePermission('catalogs.view');
const create = requirePermission('catalogs.create');
const update = requirePermission('catalogs.update');
const publish = requirePermission('catalogs.publish');
const remove = requirePermission('catalogs.delete');

export const catalogAdminRoutes = Router()
  .get('/', view, async (req, res) => {
    res.json(await queries.listAdminCatalogs(adminCatalogQuerySchema.parse(req.query)));
  })
  .post('/', create, async (req, res) => {
    res.status(201).json({ data: await queries.getAdminCatalog(await service.createCatalog(req)) });
  })
  .post('/bulk', view, async (req, res) => {
    res.json({ data: await service.bulkCatalogs(req) });
  })
  .get('/:id', view, async (req, res) => {
    res.json({ data: await queries.getAdminCatalog(idOf(req)) });
  })
  .patch('/:id', update, async (req, res) => {
    await service.updateCatalog(req, idOf(req));
    res.json({ data: await queries.getAdminCatalog(idOf(req)) });
  })
  .delete('/:id', remove, async (req, res) => {
    await service.deleteCatalog(req, idOf(req));
    res.status(204).end();
  })
  .post('/:id/photo', update, photoUpload, async (req, res) => {
    if (!req.file) throw new AppError(422, 'VALIDATION', 'Pilih gambar terlebih dahulu');
    await service.setCatalogPhoto(req, idOf(req), req.file.buffer);
    res.json({ data: await queries.getAdminCatalog(idOf(req)) });
  })
  .delete('/:id/photo', update, async (req, res) => {
    await service.setCatalogPhoto(req, idOf(req), null);
    res.json({ data: await queries.getAdminCatalog(idOf(req)) });
  })
  .post('/:id/publish', publish, async (req, res) => {
    await service.publishCatalog(req, idOf(req));
    res.json({ data: await queries.getAdminCatalog(idOf(req)) });
  })
  .post('/:id/unpublish', publish, async (req, res) => {
    await service.unpublishCatalog(req, idOf(req));
    res.json({ data: await queries.getAdminCatalog(idOf(req)) });
  })
  .post('/:id/versions', update, pdfUpload, async (req, res) => {
    if (!req.file) throw new AppError(422, 'VALIDATION', 'Pilih file PDF', { file: 'Pilih file PDF' });
    await service.addVersion(req, idOf(req), req.file);
    res.status(201).json({ data: await queries.getAdminCatalog(idOf(req)) });
  })
  .patch('/:id/versions/:versionId', update, async (req, res) => {
    const { id, versionId } = versionParams.parse(req.params);
    await service.setPartsFromPage(req, id, versionId);
    res.json({ data: await queries.getAdminCatalog(id) });
  })
  .delete('/:id/versions/:versionId', update, async (req, res) => {
    const { id, versionId } = versionParams.parse(req.params);
    await service.deleteVersion(req, id, versionId);
    res.status(204).end();
  })
  .post('/:id/versions/:versionId/activate', update, async (req, res) => {
    const { id, versionId } = versionParams.parse(req.params);
    await service.activateVersion(req, id, versionId);
    res.json({ data: await queries.getAdminCatalog(id) });
  })
  .post('/:id/versions/:versionId/ocr', update, async (req, res) => {
    const { id, versionId } = versionParams.parse(req.params);
    await service.requestOcr(req, id, versionId);
    res.json({ data: await queries.getAdminCatalog(id) });
  })
  .get('/:id/versions/:versionId/preview', view, async (req, res) => {
    const { id, versionId } = versionParams.parse(req.params);
    res.json({ data: await queries.getPreview(id, versionId) });
  })
  .get('/:id/versions/:versionId/search', view, async (req, res) => {
    const { id, versionId } = versionParams.parse(req.params);
    res.json({ data: await queries.searchAdminVersion(id, versionId, pageSearchSchema.parse(req.query).q) });
  })
  .get('/:id/versions/:versionId/spots', view, async (req, res) => {
    const { id, versionId } = versionParams.parse(req.params);
    res.json({ data: await queries.adminSpots(id, versionId) });
  })
  .get('/:id/versions/:versionId/pages/:page/parts', view, async (req, res) => {
    const { id, versionId } = versionParams.parse(req.params);
    res.json({ data: await queries.adminPageParts(id, versionId, pageParam.parse(req.params.page)) });
  })
  .get('/:id/versions/:versionId/file.pdf', view, async (req, res) => {
    const { id, versionId } = versionParams.parse(req.params);
    sendStored(res, `${(await queries.findVersion(id, versionId)).filePath}/document.pdf`, { ...PDF, ...PRIVATE });
  })
  .get('/:id/versions/:versionId/thumbs/:page.webp', view, async (req, res) => {
    const { id, versionId } = versionParams.parse(req.params);
    const page = pageParam.parse(req.params.page);
    sendStored(res, `${(await queries.findVersion(id, versionId)).filePath}/thumbs/${page}.webp`, { ...WEBP, ...PRIVATE });
  });
