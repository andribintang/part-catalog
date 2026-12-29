import { searchQuerySchema } from '@pkh/shared';
import { Router } from 'express';
import { search } from './queries.ts';

export const searchRoutes = Router().get('/search', async (req, res) => {
  res.json({ data: await search(searchQuerySchema.parse(req.query)) });
});
