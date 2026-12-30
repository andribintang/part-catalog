import { Sequelize } from 'sequelize';
import { env } from '../config/env.ts';

// Tanpa TLS, kunci login MySQL hanya boleh diambil bila koneksinya tidak keluar dari mesin ini.
const isLocal = ['127.0.0.1', 'localhost', '::1'].includes(env.DB_HOST);

export const sequelize = new Sequelize(env.DB_NAME, env.DB_USER, env.DB_PASSWORD, {
  host: env.DB_HOST,
  port: env.DB_PORT,
  dialect: 'mysql',
  dialectOptions: env.DB_SSL ? { ssl: { rejectUnauthorized: true } } : { allowPublicKeyRetrieval: isLocal },
  logging: false,
  timezone: '+00:00',
  pool: { max: 10, idle: 10_000 },
  define: { underscored: true },
});
