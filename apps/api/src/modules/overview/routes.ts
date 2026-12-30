import type { Overview } from '@pkh/shared';
import { Router } from 'express';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../../database/connection.ts';
import { requirePermission } from '../../middleware/auth.ts';

export const overviewRoutes = Router().get('/', requirePermission('dashboard.view'), async (_req, res) => {
  const [data] = await sequelize.query<Overview>(
    `SELECT
      (SELECT COUNT(*) FROM motorcycle_models) AS models,
      (SELECT COUNT(*) FROM motorcycle_variants) AS variants,
      (SELECT COUNT(*) FROM catalogs) AS catalogs,
      (SELECT COUNT(*) FROM spare_parts) AS parts,
      (SELECT COUNT(*) FROM price_list_items) AS prices,
      (SELECT COUNT(*) FROM users) AS users`,
    { type: QueryTypes.SELECT },
  );
  res.json({ data });
});
