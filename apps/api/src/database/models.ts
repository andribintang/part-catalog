import type { RoleCode, TextStatus } from '@pkh/shared';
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

export class MotorcycleCategory extends Model<
  InferAttributes<MotorcycleCategory>,
  InferCreationAttributes<MotorcycleCategory>
> {
  declare id: CreationOptional<number>;
  declare name: string;
  declare slug: string;
  declare sortOrder: number;
  declare isActive: boolean;
}
MotorcycleCategory.init(
  {
    id,
    name: DataTypes.STRING(80),
    slug: DataTypes.STRING(100),
    sortOrder: DataTypes.SMALLINT.UNSIGNED,
    isActive: DataTypes.BOOLEAN,
  },
  { sequelize, tableName: 'motorcycle_categories' },
);

export class MotorcycleModel extends Model<InferAttributes<MotorcycleModel>, InferCreationAttributes<MotorcycleModel>> {
  declare id: CreationOptional<number>;
  declare categoryId: ForeignKey<number>;
  declare name: string;
  declare slug: string;
  declare modelCode: string | null;
  declare engineCc: number | null;
  declare yearStart: number | null;
  declare yearEnd: number | null;
  declare photoPath: CreationOptional<string | null>;
  declare isActive: boolean;
}
MotorcycleModel.init(
  {
    id,
    categoryId: DataTypes.INTEGER.UNSIGNED,
    name: DataTypes.STRING(120),
    slug: DataTypes.STRING(140),
    modelCode: DataTypes.STRING(40),
    engineCc: {
      type: DataTypes.DECIMAL(6, 1),
      // MySQL mengirim DECIMAL sebagai teks.
      get() {
        const value = this.getDataValue('engineCc');
        return value === null ? null : Number(value);
      },
    },
    yearStart: DataTypes.SMALLINT.UNSIGNED,
    yearEnd: DataTypes.SMALLINT.UNSIGNED,
    photoPath: DataTypes.STRING(255),
    isActive: DataTypes.BOOLEAN,
  },
  { sequelize, tableName: 'motorcycle_models' },
);

export class MotorcycleVariant extends Model<
  InferAttributes<MotorcycleVariant>,
  InferCreationAttributes<MotorcycleVariant>
> {
  declare id: CreationOptional<number>;
  declare modelId: ForeignKey<number>;
  declare name: string;
  declare variantCode: string | null;
  declare yearStart: number | null;
  declare yearEnd: number | null;
  declare isActive: boolean;
}
MotorcycleVariant.init(
  {
    id,
    modelId: DataTypes.INTEGER.UNSIGNED,
    name: DataTypes.STRING(120),
    variantCode: DataTypes.STRING(40),
    yearStart: DataTypes.SMALLINT.UNSIGNED,
    yearEnd: DataTypes.SMALLINT.UNSIGNED,
    isActive: DataTypes.BOOLEAN,
  },
  { sequelize, tableName: 'motorcycle_variants' },
);

export class Catalog extends Model<InferAttributes<Catalog>, InferCreationAttributes<Catalog>> {
  declare id: CreationOptional<number>;
  declare modelId: ForeignKey<number>;
  declare title: string;
  declare slug: string;
  declare periodStart: number | null;
  declare periodEnd: number | null;
  declare currentVersionId: CreationOptional<number | null>;
  declare status: CreationOptional<'draft' | 'published' | 'archived'>;
  declare allowDownload: boolean;
  declare publishedAt: CreationOptional<Date | null>;
}
Catalog.init(
  {
    id,
    modelId: DataTypes.INTEGER.UNSIGNED,
    title: DataTypes.STRING(190),
    slug: DataTypes.STRING(210),
    periodStart: DataTypes.SMALLINT.UNSIGNED,
    periodEnd: DataTypes.SMALLINT.UNSIGNED,
    currentVersionId: DataTypes.INTEGER.UNSIGNED,
    status: { type: DataTypes.ENUM('draft', 'published', 'archived'), defaultValue: 'draft' },
    allowDownload: DataTypes.BOOLEAN,
    publishedAt: DataTypes.DATE(3),
  },
  { sequelize, tableName: 'catalogs' },
);

export class CatalogVersion extends Model<InferAttributes<CatalogVersion>, InferCreationAttributes<CatalogVersion>> {
  declare id: CreationOptional<number>;
  declare catalogId: ForeignKey<number>;
  declare versionLabel: string;
  declare publicId: string;
  declare originalName: string;
  /** Folder versi, relatif terhadap STORAGE_DIR. */
  declare filePath: string;
  declare fileSize: number;
  declare sha256: string;
  declare pageCount: CreationOptional<number | null>;
  declare textStatus: CreationOptional<TextStatus | null>;
  declare processStatus: CreationOptional<'pending' | 'processing' | 'ready' | 'failed'>;
  declare processError: CreationOptional<string | null>;
  declare uploadedBy: ForeignKey<number | null>;
  declare createdAt: CreationOptional<Date>;
}
CatalogVersion.init(
  {
    id,
    catalogId: DataTypes.INTEGER.UNSIGNED,
    versionLabel: DataTypes.STRING(40),
    publicId: DataTypes.CHAR(36),
    originalName: DataTypes.STRING(255),
    filePath: DataTypes.STRING(255),
    fileSize: DataTypes.BIGINT.UNSIGNED,
    sha256: DataTypes.CHAR(64),
    pageCount: DataTypes.INTEGER.UNSIGNED,
    textStatus: DataTypes.ENUM('native', 'ocr', 'none'),
    processStatus: { type: DataTypes.ENUM('pending', 'processing', 'ready', 'failed'), defaultValue: 'pending' },
    processError: DataTypes.STRING(500),
    uploadedBy: DataTypes.INTEGER.UNSIGNED,
    createdAt: DataTypes.DATE(3),
  },
  { sequelize, tableName: 'catalog_versions' },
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
