import { QueryTypes, type Transaction } from 'sequelize';
import { sequelize } from '../database/connection.ts';

/** SELECT mentah berparameter. */
export const select = <T extends object>(sql: string, replacements: Record<string, unknown> = {}, transaction?: Transaction) =>
  sequelize.query<T>(sql, { replacements, type: QueryTypes.SELECT, transaction: transaction ?? null });

export const execute = (sql: string, replacements: Record<string, unknown> = {}, transaction?: Transaction) =>
  sequelize.query(sql, { replacements, transaction: transaction ?? null });
