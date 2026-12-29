import { type ActivityRow, pageQuerySchema } from '@pkh/shared';
import { Router } from 'express';
import { ActivityLog, User } from '../../database/models.ts';
import { requirePermission } from '../../middleware/auth.ts';
import { offsetOf, pageMeta } from '../../services/pagination.ts';

export const activityRoutes = Router().get('/', requirePermission('logs.view'), async (req, res) => {
  const query = pageQuerySchema.parse(req.query);
  const { rows, count } = await ActivityLog.findAndCountAll({
    include: [{ model: User, as: 'user', attributes: ['name'] }],
    order: [['id', 'DESC']],
    ...offsetOf(query),
  });
  const data: ActivityRow[] = rows.map((r) => ({
    id: r.id,
    action: r.action,
    entityType: r.entityType,
    entityId: r.entityId,
    userName: r.user?.name ?? null,
    createdAt: r.createdAt.toISOString(),
  }));
  res.json({ data, meta: pageMeta(query, count) });
});
