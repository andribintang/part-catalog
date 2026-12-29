import type { Request } from 'express';
import type { Transaction } from 'sequelize';
import { ActivityLog } from '../database/models.ts';

interface Entry {
  action: string;
  entityType?: string;
  entityId?: number;
  before?: object;
  after?: object;
}

/** Jangan pernah memasukkan kata sandi atau token ke before/after. */
export const logActivity = (req: Request, entry: Entry, transaction?: Transaction, userId = req.user?.id) =>
  ActivityLog.create(
    {
      userId: userId ?? null,
      action: entry.action,
      entityType: entry.entityType ?? null,
      entityId: entry.entityId ?? null,
      beforeJson: entry.before ?? null,
      afterJson: entry.after ?? null,
      ip: req.ip ?? null,
    },
    { transaction: transaction ?? null },
  );
