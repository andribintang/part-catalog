import { PERMISSIONS, ROLES, ROLE_CODES } from '@pkh/shared';
import { sequelize } from './connection.ts';
import { Permission, Role } from './models.ts';

/** Menyamakan tabel role dan permission dengan definisi di @pkh/shared. Aman diulang. */
export async function syncRoles() {
  await sequelize.transaction(async (transaction) => {
    await Permission.bulkCreate(
      Object.entries(PERMISSIONS).map(([code, description]) => ({ code, description })),
      { updateOnDuplicate: ['description'], transaction },
    );
    await Role.bulkCreate(
      ROLE_CODES.map((code) => ({ code, name: ROLES[code].name, isSystem: true })),
      { updateOnDuplicate: ['name'], transaction },
    );
    const permissions = await Permission.findAll({ transaction });
    for (const role of await Role.findAll({ where: { isSystem: true }, transaction })) {
      const allowed: string[] = ROLES[role.code].permissions;
      await role.setPermissions(
        permissions.filter((p) => allowed.includes(p.code)),
        { transaction },
      );
    }
  });
}
