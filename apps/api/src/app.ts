import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import express, { Router } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env, isHttps } from './config/env.ts';
import { logger } from './config/logger.ts';
import { sequelize } from './database/connection.ts';
import { requireLogin } from './middleware/auth.ts';
import { apiNotFound, errorHandler } from './middleware/errors.ts';
import { maintenanceGate } from './middleware/maintenance.ts';
import { requireSameOrigin } from './middleware/origin.ts';
import { createLimiters } from './middleware/rate-limits.ts';
import { activityRoutes } from './modules/activity/routes.ts';
import { analyticsRoutes, eventRoutes } from './modules/analytics/routes.ts';
import { authRoutes } from './modules/auth/routes.ts';
import { catalogAdminRoutes, catalogFileRoutes, catalogPublicRoutes } from './modules/catalogs/routes.ts';
import { motorcycleAdminRoutes, motorcyclePublicRoutes } from './modules/motorcycles/routes.ts';
import { overviewRoutes } from './modules/overview/routes.ts';
import { partAdminRoutes, partPublicRoutes } from './modules/parts/routes.ts';
import { priceAdminRoutes, pricePublicRoutes } from './modules/prices/routes.ts';
import { publicRoutes } from './modules/public/routes.ts';
import { pushRoutes } from './modules/push/routes.ts';
import { searchAdminRoutes, searchRoutes } from './modules/search/routes.ts';
import { pageRoute, seoRoutes } from './modules/seo/routes.ts';
import { settingsRoutes } from './modules/settings/routes.ts';
import { userRoutes } from './modules/users/routes.ts';

const WEB_DIST = fileURLToPath(new URL('../../web/dist', import.meta.url));

export function createApp() {
  const app = express();
  const limiters = createLimiters();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          // wasm-unsafe-eval: dekoder gambar PDF.js (JPEG 2000, JBIG2) untuk katalog hasil scan.
          scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
          styleSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          fontSrc: ["'self'"],
          connectSrc: ["'self'"],
          workerSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: isHttps ? [] : null,
        },
      },
      // Tanpa includeSubDomains: situs lain di domain yang sama belum tentu memakai HTTPS.
      strictTransportSecurity: isHttps && { maxAge: 31_536_000, includeSubDomains: false },
    }),
  );
  app.use(compression());

  app.get('/health', async (_req, res) => {
    try {
      await sequelize.query('SELECT 1');
      // Kode commit yang sedang berjalan, diisi saat build; dipakai untuk memastikan deploy sudah terpasang.
      res.json({ status: 'ok', version: process.env.APP_VERSION });
    } catch {
      res.status(503).json({ status: 'database_unavailable' });
    }
  });

  const admin = Router()
    .use(requireLogin)
    .use('/overview', overviewRoutes)
    .use('/analytics', analyticsRoutes)
    .use('/users', userRoutes)
    .use('/activity-logs', activityRoutes)
    .use('/catalogs', catalogAdminRoutes)
    .use(partAdminRoutes)
    .use(searchAdminRoutes)
    .use(priceAdminRoutes)
    .use(motorcycleAdminRoutes)
    .use(settingsRoutes);

  const api = Router()
    .use(pinoHttp({ logger }))
    .use(limiters.api)
    .use(requireSameOrigin)
    .use(express.json({ limit: '100kb' }))
    .use(cookieParser())
    // Browser harus selalu bertanya ulang; salinan offline diatur service worker.
    .use((_req, res, next) => {
      res.set('Cache-Control', 'no-cache');
      next();
    })
    .use(maintenanceGate)
    .use(publicRoutes)
    .use(motorcyclePublicRoutes)
    .use(catalogPublicRoutes)
    .use(partPublicRoutes)
    .use(pricePublicRoutes)
    .use(searchRoutes)
    .use(eventRoutes(limiters.events))
    .use(pushRoutes(limiters.events))
    .use(['/auth', '/admin'], (_req, res, next) => {
      res.set('Cache-Control', 'no-store');
      next();
    })
    .use('/auth', authRoutes(limiters))
    .use('/admin', admin)
    .use(apiNotFound);

  app.use('/api/v1/files', limiters.files, catalogFileRoutes, apiNotFound);
  app.use('/api/v1', api);
  app.use('/api', apiNotFound);

  // Nama gambar memuat ID acak dan isinya tidak pernah berubah, jadi aman dicache selamanya.
  app.use(
    '/media',
    express.static(join(env.STORAGE_DIR, 'images'), { immutable: true, maxAge: '1y', index: false, fallthrough: false }),
  );

  app.use(seoRoutes(limiters.preview));

  if (existsSync(WEB_DIST)) {
    app.use('/pdfjs', express.static(join(WEB_DIST, 'pdfjs'), { immutable: true, maxAge: '1y', fallthrough: false }));
    app.use('/assets', express.static(join(WEB_DIST, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
    app.use(express.static(WEB_DIST, { index: false, cacheControl: false, setHeaders: (res) => res.set('Cache-Control', 'no-cache') }));
    app.get('/{*path}', limiters.pages, pageRoute(readFileSync(join(WEB_DIST, 'index.html'), 'utf8')));
  }

  app.use(errorHandler);
  return app;
}
