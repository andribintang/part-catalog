import type { CategoryRow, PublicConfig } from '@pkh/shared';
import { Router } from 'express';
import { QueryTypes } from 'sequelize';
import packageJson from '../../../package.json' with { type: 'json' };
import { sequelize } from '../../database/connection.ts';
import { SystemSetting } from '../../database/models.ts';

export const publicRoutes = Router()
  .get('/config', async (_req, res) => {
    const [name, [updates]] = await Promise.all([
      SystemSetting.findOne({ where: { key: 'app.name', isPublic: true } }),
      sequelize.query<{ catalog: Date | null; price: Date | null }>(
        `SELECT
          (SELECT MAX(published_at) FROM catalogs WHERE status = 'published') AS catalog,
          (SELECT MAX(published_at) FROM price_lists WHERE status = 'published') AS price`,
        { type: QueryTypes.SELECT },
      ),
    ]);
    const data: PublicConfig = {
      appName: typeof name?.valueJson === 'string' ? name.valueJson : 'PART KATALOG HONDA',
      version: packageJson.version,
      lastCatalogUpdate: updates?.catalog?.toISOString() ?? null,
      lastPriceUpdate: updates?.price?.toISOString() ?? null,
    };
    res.json({ data });
  })
  .get('/categories', async (_req, res) => {
    const data = await sequelize.query<CategoryRow>(
      `SELECT c.id, c.name, c.slug, COUNT(m.id) AS modelCount
       FROM motorcycle_categories c
       LEFT JOIN motorcycle_models m ON m.category_id = c.id AND m.is_active
       WHERE c.is_active
       GROUP BY c.id
       ORDER BY c.sort_order, c.name`,
      { type: QueryTypes.SELECT },
    );
    res.json({ data });
  });
