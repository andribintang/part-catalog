import type { PublicConfig } from '@pkh/shared';
import { Router } from 'express';
import packageJson from '../../../package.json' with { type: 'json' };
import { env } from '../../config/env.ts';
import { MAINTENANCE_MESSAGE, isStaff } from '../../middleware/maintenance.ts';
import { logoUrl } from '../../services/branding.ts';
import { select } from '../../services/db.ts';
import { loadSettings } from '../../services/settings.ts';

export const publicRoutes = Router().get('/config', async (req, res) => {
  const [s, [updates]] = await Promise.all([
    loadSettings(),
    select<{ catalog: Date | null; price: Date | null }>(
      `SELECT
        (SELECT MAX(published_at) FROM catalogs WHERE status = 'published') AS catalog,
        (SELECT MAX(published_at) FROM price_lists WHERE status = 'published') AS price`,
    ),
  ]);
  const data: PublicConfig = {
    appName: s.appName,
    logo: logoUrl(s.images.logo),
    description: s.description,
    company: { name: s.companyName, address: s.companyAddress, phone: s.companyPhone, email: s.companyEmail },
    maintenance: s.maintenance ? { message: s.maintenanceMessage || MAINTENANCE_MESSAGE, bypass: await isStaff(req) } : null,
    pushKey: env.VAPID_PUBLIC_KEY || null,
    version: packageJson.version,
    lastCatalogUpdate: updates?.catalog?.toISOString() ?? null,
    lastPriceUpdate: updates?.price?.toISOString() ?? null,
  };
  res.json({ data });
});
