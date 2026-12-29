import { Sequelize } from 'sequelize';
import { env } from '../config/env.ts';

export const sequelize = new Sequelize(env.DB_NAME, env.DB_USER, env.DB_PASSWORD, {
  host: env.DB_HOST,
  port: env.DB_PORT,
  dialect: 'mysql',
  logging: false,
  timezone: '+00:00',
  pool: { max: 10, idle: 10_000 },
  define: { underscored: true },
});
