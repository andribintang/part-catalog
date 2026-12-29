import type { RoleCode } from '@pkh/shared';
import {
  type BelongsToManySetAssociationsMixin,
  type CreationOptional,
  DataTypes,
  type ForeignKey,
  type InferAttributes,
  type InferCreationAttributes,
  Model,
  type NonAttribute,
} from 'sequelize';
import { sequelize } from './connection.ts';

// Model lain ditambahkan bersama modulnya. Skema lengkap ada di migrations/.

const id = { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true } as const;
const bigId = { ...id, type: DataTypes.BIGINT.UNSIGNED } as const;

export class Permission extends Model<InferAttributes<Permission>, InferCreationAttributes<Permission>> {
  declare id: CreationOptional<number>;
  declare code: string;
  declare description: string;
}
Permission.init(
  { id, code: DataTypes.STRING(60), description: DataTypes.STRING(190) },
  { sequelize, tableName: 'permissions' },
);

export class Role extends Model<InferAttributes<Role>, InferCreationAttributes<Role>> {
  declare id: CreationOptional<number>;
  declare code: RoleCode;
  declare name: string;
  declare isSystem: CreationOptional<boolean>;
  declare permissions?: NonAttribute<Permission[]>;
  declare setPermissions: BelongsToManySetAssociationsMixin<Permission, number>;
}
Role.init(
  { id, code: DataTypes.STRING(40), name: DataTypes.STRING(80), isSystem: DataTypes.BOOLEAN },
  { sequelize, tableName: 'roles' },
);

export class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
  declare id: CreationOptional<number>;
  declare roleId: ForeignKey<number>;
  declare name: string;
  declare email: string;
  declare passwordHash: string;
  declare isActive: CreationOptional<boolean>;
  declare mustChangePassword: CreationOptional<boolean>;
  declare lastLoginAt: CreationOptional<Date | null>;
  declare createdAt: CreationOptional<Date>;
  declare role?: NonAttribute<Role>;
}
User.init(
  {
    id,
    roleId: DataTypes.INTEGER.UNSIGNED,
    name: DataTypes.STRING(120),
    email: DataTypes.STRING(190),
    passwordHash: DataTypes.STRING(255),
    isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
    mustChangePassword: { type: DataTypes.BOOLEAN, defaultValue: false },
    lastLoginAt: DataTypes.DATE(3),
    createdAt: DataTypes.DATE(3),
  },
  { sequelize, tableName: 'users' },
);

export class Session extends Model<InferAttributes<Session>, InferCreationAttributes<Session>> {
  declare id: string;
  declare userId: ForeignKey<number>;
  declare lastSeenAt: Date;
  declare expiresAt: Date;
  declare user?: NonAttribute<User>;
}
Session.init(
  {
    id: { type: DataTypes.CHAR(64), primaryKey: true },
    userId: DataTypes.INTEGER.UNSIGNED,
    lastSeenAt: DataTypes.DATE(3),
    expiresAt: DataTypes.DATE(3),
  },
  { sequelize, tableName: 'sessions' },
);

export class ActivityLog extends Model<InferAttributes<ActivityLog>, InferCreationAttributes<ActivityLog>> {
  declare id: CreationOptional<number>;
  declare userId: ForeignKey<number | null>;
  declare action: string;
  declare entityType: CreationOptional<string | null>;
  declare entityId: CreationOptional<number | null>;
  declare beforeJson: CreationOptional<object | null>;
  declare afterJson: CreationOptional<object | null>;
  declare ip: CreationOptional<string | null>;
  declare createdAt: CreationOptional<Date>;
  declare user?: NonAttribute<User>;
}
ActivityLog.init(
  {
    id: bigId,
    userId: DataTypes.INTEGER.UNSIGNED,
    action: DataTypes.STRING(80),
    entityType: DataTypes.STRING(60),
    entityId: DataTypes.BIGINT.UNSIGNED,
    beforeJson: DataTypes.JSON,
    afterJson: DataTypes.JSON,
    ip: DataTypes.STRING(45),
    createdAt: DataTypes.DATE(3),
  },
  { sequelize, tableName: 'activity_logs', updatedAt: false },
);

export class SystemSetting extends Model<InferAttributes<SystemSetting>, InferCreationAttributes<SystemSetting>> {
  declare key: string;
  declare valueJson: unknown;
  declare isPublic: CreationOptional<boolean>;
}
SystemSetting.init(
  { key: { type: DataTypes.STRING(80), primaryKey: true }, valueJson: DataTypes.JSON, isPublic: DataTypes.BOOLEAN },
  { sequelize, tableName: 'system_settings' },
);

const rolePermission = {
  through: 'role_permissions',
  timestamps: false,
  foreignKey: 'role_id',
  otherKey: 'permission_id',
} as const;
Role.belongsToMany(Permission, { ...rolePermission, as: 'permissions' });
User.belongsTo(Role, { foreignKey: 'roleId', as: 'role' });
Session.belongsTo(User, { foreignKey: 'userId', as: 'user' });
ActivityLog.belongsTo(User, { foreignKey: 'userId', as: 'user' });
