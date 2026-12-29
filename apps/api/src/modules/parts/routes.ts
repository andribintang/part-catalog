import { PHOTO_MAX_MB, adminPartQuerySchema, idParamSchema, partNumberParamSchema } from '@pkh/shared';
import { type Request, type Response, Router } from 'express';
import multer from 'multer';
import { requirePermission } from '../../middleware/auth.ts';
import { AppError } from '../../middleware/errors.ts';
import * as queries from './queries.ts';
import * as service from './service.ts';

const idOf = (req: Request) => idParamSchema.parse(req.params).id;
const photoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: PHOTO_MAX_MB * 1024 * 1024, files: 1, fields: 0 } }).single('photo');

const view = requirePermission('parts.view');
const create = requirePermission('parts.create');
const update = requirePermission('parts.update');
const remove = requirePermission('parts.delete');

export const partPublicRoutes = Router()
  .get('/part-categories', async (_req, res) => {
    res.json({ data: (await queries.listPartCategories()).filter((c) => c.partCount > 0) });
  })
  .get('/parts/:partNumber', async (req, res) => {
    res.json({ data: await queries.getPublicPart(partNumberParamSchema.parse(req.params).partNumber) });
  });

const sendPart = async (res: Response, id: number, status = 200) => void res.status(status).json({ data: await queries.getAdminPart(id) });
const sendCategories = async (res: Response, status = 200) => void res.status(status).json({ data: await queries.listPartCategories() });

export const partAdminRoutes = Router()
  .get('/part-categories', view, async (_req, res) => sendCategories(res))
  .post('/part-categories', create, async (req, res) => {
    await service.createPartCategory(req);
    await sendCategories(res, 201);
  })
  .patch('/part-categories/:id', update, async (req, res) => {
    await service.updatePartCategory(req, idOf(req));
    await sendCategories(res);
  })
  .delete('/part-categories/:id', remove, async (req, res) => {
    await service.deletePartCategory(req, idOf(req));
    res.status(204).end();
  })
  .get('/parts', view, async (req, res) => {
    res.json(await queries.listAdminParts(adminPartQuerySchema.parse(req.query)));
  })
  .post('/parts', create, async (req, res) => sendPart(res, await service.createPart(req), 201))
  .get('/parts/:id', view, async (req, res) => sendPart(res, idOf(req)))
  .patch('/parts/:id', update, async (req, res) => {
    await service.updatePart(req, idOf(req));
    await sendPart(res, idOf(req));
  })
  .delete('/parts/:id', remove, async (req, res) => {
    await service.deletePart(req, idOf(req));
    res.status(204).end();
  })
  .post('/parts/:id/photo', update, photoUpload, async (req, res) => {
    if (!req.file) throw new AppError(422, 'VALIDATION', 'Pilih foto', { photo: 'Pilih foto' });
    await service.setPartPhoto(req, idOf(req), req.file.buffer);
    await sendPart(res, idOf(req));
  })
  .delete('/parts/:id/photo', update, async (req, res) => {
    await service.setPartPhoto(req, idOf(req), null);
    await sendPart(res, idOf(req));
  })
  .put('/parts/:id/compatibilities', update, async (req, res) => {
    await service.setCompatibilities(req, idOf(req));
    await sendPart(res, idOf(req));
  });
