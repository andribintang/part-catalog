import { PHOTO_MAX_MB, adminModelQuerySchema, idParamSchema, publicModelQuerySchema, slugParamSchema } from '@pkh/shared';
import { type Request, Router } from 'express';
import multer from 'multer';
import { requirePermission } from '../../middleware/auth.ts';
import { AppError } from '../../middleware/errors.ts';
import { getAdminModel, getPublicModel, listAdminCategories, listAdminModels, listPublicCategories, listPublicModels } from './queries.ts';
import * as service from './service.ts';

const idOf = (req: Request) => idParamSchema.parse(req.params).id;
const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: PHOTO_MAX_MB * 1024 * 1024, files: 1, fields: 0 },
}).single('photo');

const view = requirePermission('models.view');
const create = requirePermission('models.create');
const update = requirePermission('models.update');
const remove = requirePermission('models.delete');

export const motorcyclePublicRoutes = Router()
  .get('/categories', async (_req, res) => {
    res.json({ data: await listPublicCategories() });
  })
  .get('/models', async (req, res) => {
    res.json(await listPublicModels(publicModelQuerySchema.parse(req.query)));
  })
  .get('/models/:slug', async (req, res) => {
    res.json({ data: await getPublicModel(slugParamSchema.parse(req.params).slug) });
  });

export const motorcycleAdminRoutes = Router()
  .get('/categories', view, async (_req, res) => {
    res.json({ data: await listAdminCategories() });
  })
  .post('/categories', create, async (req, res) => {
    res.status(201).json({ data: await service.createCategory(req) });
  })
  .patch('/categories/:id', update, async (req, res) => {
    res.json({ data: await service.updateCategory(req, idOf(req)) });
  })
  .delete('/categories/:id', remove, async (req, res) => {
    await service.deleteCategory(req, idOf(req));
    res.status(204).end();
  })
  .get('/models', view, async (req, res) => {
    res.json(await listAdminModels(adminModelQuerySchema.parse(req.query)));
  })
  .post('/models', create, async (req, res) => {
    res.status(201).json({ data: await getAdminModel(await service.createModel(req)) });
  })
  .get('/models/:id', view, async (req, res) => {
    res.json({ data: await getAdminModel(idOf(req)) });
  })
  .patch('/models/:id', update, async (req, res) => {
    await service.updateModel(req, idOf(req));
    res.json({ data: await getAdminModel(idOf(req)) });
  })
  .delete('/models/:id', remove, async (req, res) => {
    await service.deleteModel(req, idOf(req));
    res.status(204).end();
  })
  .post('/models/:id/photo', update, photoUpload, async (req, res) => {
    if (!req.file) throw new AppError(422, 'VALIDATION', 'Pilih file foto terlebih dahulu');
    await service.setModelPhoto(req, idOf(req), req.file.buffer);
    res.json({ data: await getAdminModel(idOf(req)) });
  })
  .delete('/models/:id/photo', update, async (req, res) => {
    await service.setModelPhoto(req, idOf(req), null);
    res.json({ data: await getAdminModel(idOf(req)) });
  })
  .post('/models/:id/variants', create, async (req, res) => {
    res.status(201).json({ data: await service.createVariant(req, idOf(req)) });
  })
  .patch('/variants/:id', update, async (req, res) => {
    res.json({ data: await service.updateVariant(req, idOf(req)) });
  })
  .delete('/variants/:id', remove, async (req, res) => {
    await service.deleteVariant(req, idOf(req));
    res.status(204).end();
  });
