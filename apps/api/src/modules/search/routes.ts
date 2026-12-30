import { idParamSchema, searchQuerySchema } from '@pkh/shared';
import { type Response, Router } from 'express';
import { requirePermission } from '../../middleware/auth.ts';
import { search } from './queries.ts';
import * as synonyms from './synonyms.ts';

export const searchRoutes = Router().get('/search', async (req, res) => {
  res.json({ data: await search(searchQuerySchema.parse(req.query)) });
});

const sendList = async (res: Response, status = 200) => void res.status(status).json({ data: await synonyms.listSynonyms() });

export const searchAdminRoutes = Router()
  .get('/search-synonyms', requirePermission('parts.view'), async (_req, res) => sendList(res))
  .post('/search-synonyms', requirePermission('parts.create'), async (req, res) => {
    await synonyms.createSynonym(req);
    await sendList(res, 201);
  })
  .put('/search-synonyms/:id', requirePermission('parts.update'), async (req, res) => {
    await synonyms.updateSynonym(req, idParamSchema.parse(req.params).id);
    await sendList(res);
  })
  .delete('/search-synonyms/:id', requirePermission('parts.delete'), async (req, res) => {
    await synonyms.deleteSynonym(req, idParamSchema.parse(req.params).id);
    res.status(204).end();
  });
