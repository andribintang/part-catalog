import { type Analytics, type UsageDay, analyticsQuerySchema, usageEventSchema } from '@pkh/shared';
import { type RequestHandler, Router } from 'express';
import { requirePermission } from '../../middleware/auth.ts';
import { execute, select } from '../../services/db.ts';
import { todayWib } from '../../services/wib.ts';
import { findSession, readSessionToken } from '../auth/sessions.ts';
import { pushConfigured } from '../push/config.ts';
import { getPublicCatalog } from '../catalogs/queries.ts';

const BOT = /bot|crawl|spider|slurp|lighthouse/i;
const SEARCH_LOG_DAYS = 180;

const count = (metric: string, catalogId: number | null = null) =>
  execute(
    `INSERT INTO analytics_daily (day, metric, catalog_id, total) VALUES (:day, :metric, :catalogId, 1)
     ON DUPLICATE KEY UPDATE total = total + 1`,
    { day: todayWib(), metric, catalogId },
  );

/** Robot dan pengelola yang sedang login tidak dihitung supaya angkanya mencerminkan pengunjung. */
const isVisitor: RequestHandler = async (req, res, next) => {
  const token = readSessionToken(req);
  if (BOT.test(req.get('User-Agent') ?? '') || (token && (await findSession(token)))) return void res.status(204).end();
  next();
};

export const eventRoutes = (limit: RequestHandler) =>
  Router().post('/events', limit, isVisitor, async (req, res) => {
    const event = usageEventSchema.parse(req.body);
    if (event.type === 'visit') await count('visit');
    if (event.type === 'catalog') await count('catalog', (await getPublicCatalog(event.slug)).id);
    if (event.type === 'search') {
      await count('search');
      const q = event.q.toLowerCase().replace(/\s+/g, ' ');
      await execute("INSERT INTO search_logs (query_norm, result_count, source) VALUES (:q, :found, 'web')", { q, found: Number(event.found) });
    }
    res.status(204).end();
  });

/** Kata pencarian hanya disimpan sementara; jumlah hariannya tetap ada. */
export const pruneSearchLogs = () => execute('DELETE FROM search_logs WHERE created_at < NOW() - INTERVAL :days DAY', { days: SEARCH_LOG_DAYS });

const dayBefore = (day: string, days: number) => new Date(Date.parse(day) - days * 86_400_000).toISOString().slice(0, 10);

export const analyticsRoutes = Router().get('/', requirePermission('analytics.view'), async (req, res) => {
  const { days } = analyticsQuerySchema.parse(req.query);
  const today = todayWib();
  const from = dayBefore(today, days - 1);
  // created_at tersimpan dalam UTC, sedangkan hari di sini dimulai pukul 00.00 WIB.
  const searches = (extra: string) =>
    select<{ q: string; total: number }>(
      `SELECT query_norm AS q, COUNT(*) AS total FROM search_logs WHERE created_at >= :from - INTERVAL 7 HOUR ${extra}
       GROUP BY query_norm ORDER BY total DESC, q LIMIT 10`,
      { from },
    );
  const [rows, topCatalogs, topSearches, missedSearches, [push]] = await Promise.all([
    select<UsageDay>(
      `SELECT DATE_FORMAT(day, '%Y-%m-%d') AS day,
         CAST(SUM(IF(metric = 'visit', total, 0)) AS SIGNED) AS visits,
         CAST(SUM(IF(metric = 'catalog', total, 0)) AS SIGNED) AS catalogs,
         CAST(SUM(IF(metric = 'search', total, 0)) AS SIGNED) AS searches
       FROM analytics_daily WHERE day >= :from GROUP BY analytics_daily.day`,
      { from },
    ),
    select<Analytics['topCatalogs'][number]>(
      `SELECT k.id, k.title, m.name AS modelName, CAST(SUM(a.total) AS SIGNED) AS total
       FROM analytics_daily a JOIN catalogs k ON k.id = a.catalog_id JOIN motorcycle_models m ON m.id = k.model_id
       WHERE a.day >= :from AND a.metric = 'catalog' GROUP BY k.id ORDER BY total DESC, k.title LIMIT 10`,
      { from },
    ),
    searches(''),
    searches('AND result_count = 0'),
    select<{ total: number }>('SELECT COUNT(*) AS total FROM push_subscriptions'),
  ]);
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const data: Analytics = {
    daily: Array.from({ length: days }, (_, i) => {
      const day = dayBefore(today, days - 1 - i);
      return byDay.get(day) ?? { day, visits: 0, catalogs: 0, searches: 0 };
    }),
    topCatalogs,
    topSearches,
    missedSearches,
    subscribers: pushConfigured() ? push!.total : null,
  };
  res.json({ data });
});
