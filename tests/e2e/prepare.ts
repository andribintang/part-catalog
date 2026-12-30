import { Catalog, CatalogVersion, MotorcycleModel, MotorcycleVariant, Role, Session, User } from '../../apps/api/src/database/models.ts';
import { sequelize } from '../../apps/api/src/database/connection.ts';
import { migrate } from '../../apps/api/src/database/migrate.ts';
import { hashPassword } from '../../apps/api/src/services/passwords.ts';
import { ADMIN, E2E_PASSWORD, VIEWER } from './accounts.ts';

if (!sequelize.getDatabaseName().endsWith('_test')) throw new Error('Tes E2E hanya boleh memakai database *_test.');

await migrate();
for (const table of ['jobs', 'analytics_daily', 'search_logs', 'push_subscriptions', 'system_settings', 'import_batches', 'price_history']) await sequelize.query(`DELETE FROM ${table}`);
await sequelize.query('UPDATE spare_parts SET current_price_list_id = NULL');
for (const table of ['price_list_items', 'price_lists', 'spare_parts', 'spare_part_categories']) await sequelize.query(`DELETE FROM ${table}`);
await Catalog.update({ currentVersionId: null }, { where: {} });
await CatalogVersion.destroy({ where: {} });
await Catalog.destroy({ where: {} });
await MotorcycleVariant.destroy({ where: {} });
await MotorcycleModel.destroy({ where: {} });
await Session.destroy({ where: {} });
await User.destroy({ where: {} });
const passwordHash = await hashPassword(E2E_PASSWORD);
for (const [account, code] of [[ADMIN, 'super_admin'], [VIEWER, 'viewer']] as const) {
  const role = await Role.findOne({ where: { code }, rejectOnEmpty: true });
  await User.create({ ...account, roleId: role.id, passwordHash });
}
await sequelize.close();
