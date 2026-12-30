import type { PublicConfig } from '@pkh/shared';
import { Router } from 'express';
import { QueryTypes } from 'sequelize';
import packageJson from '../../../package.json' with { type: 'json' };
import { env } from '../../config/env.ts';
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
      pushKey: env.VAPID_PUBLIC_KEY || null,
      version: packageJson.version,
      lastCatalogUpdate: updates?.catalog?.toISOString() ?? null,
      lastPriceUpdate: updates?.price?.toISOString() ?? null,
    };
    res.json({ data });
  });
