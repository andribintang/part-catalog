import type { ImportBatch, ImportMapping, ImportSummary, RoleCode, TextStatus } from '@pkh/shared';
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
  declare photoPath: CreationOptional<string | null>;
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
    photoPath: DataTypes.STRING(255),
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
  /** Halaman sebelum ini (petunjuk pemakaian) tidak dicocokkan dengan data part. */
  declare partsFromPage: CreationOptional<number>;
  declare refsTotal: CreationOptional<number | null>;
  declare refsFound: CreationOptional<number | null>;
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
    partsFromPage: { type: DataTypes.INTEGER.UNSIGNED, defaultValue: 1 },
    refsTotal: DataTypes.INTEGER.UNSIGNED,
    refsFound: DataTypes.INTEGER.UNSIGNED,
    textStatus: DataTypes.ENUM('native', 'ocr', 'none'),
    processStatus: { type: DataTypes.ENUM('pending', 'processing', 'ready', 'failed'), defaultValue: 'pending' },
    processError: DataTypes.STRING(500),
    uploadedBy: DataTypes.INTEGER.UNSIGNED,
    createdAt: DataTypes.DATE(3),
  },
  { sequelize, tableName: 'catalog_versions' },
);

export class PartCategory extends Model<InferAttributes<PartCategory>, InferCreationAttributes<PartCategory>> {
  declare id: CreationOptional<number>;
  declare name: string;
  declare slug: string;
  declare sortOrder: CreationOptional<number>;
}
PartCategory.init(
  { id, name: DataTypes.STRING(80), slug: DataTypes.STRING(100), sortOrder: DataTypes.SMALLINT.UNSIGNED },
  { sequelize, tableName: 'spare_part_categories' },
);

export class SearchSynonymRow extends Model<InferAttributes<SearchSynonymRow>, InferCreationAttributes<SearchSynonymRow>> {
  declare id: CreationOptional<number>;
  declare term: string;
  /** Padanan di nama part, dipisah ", ". */
  declare matches: string;
}
SearchSynonymRow.init({ id, term: DataTypes.STRING(60), matches: DataTypes.STRING(500) }, { sequelize, tableName: 'search_synonyms' });

/** Kolom current_* dan is_discontinued sengaja tidak ada di sini: hanya current-prices.ts yang boleh mengubahnya. */
export class SparePart extends Model<InferAttributes<SparePart>, InferCreationAttributes<SparePart>> {
  declare id: CreationOptional<number>;
  declare partNumber: string;
  declare partNumberNorm: string;
  declare name: string;
  declare categoryId: CreationOptional<number | null>;
  declare imagePath: CreationOptional<string | null>;
  declare supersededById: CreationOptional<number | null>;
  declare isActive: CreationOptional<boolean>;
}
SparePart.init(
  {
    id,
    partNumber: DataTypes.STRING(40),
    partNumberNorm: DataTypes.STRING(40),
    name: DataTypes.STRING(190),
    categoryId: DataTypes.INTEGER.UNSIGNED,
    imagePath: DataTypes.STRING(255),
    supersededById: DataTypes.INTEGER.UNSIGNED,
    isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
  },
  { sequelize, tableName: 'spare_parts' },
);

export class PriceList extends Model<InferAttributes<PriceList>, InferCreationAttributes<PriceList>> {
  declare id: CreationOptional<number>;
  declare name: string;
  declare period: string;
  declare effectiveFrom: string;
  declare scope: 'full' | 'partial';
  declare status: CreationOptional<'draft' | 'published' | 'unpublished'>;
  declare publishedAt: CreationOptional<Date | null>;
  declare publishedBy: CreationOptional<number | null>;
}
PriceList.init(
  {
    id,
    name: DataTypes.STRING(120),
    period: DataTypes.CHAR(7),
    effectiveFrom: DataTypes.DATEONLY,
    scope: DataTypes.ENUM('full', 'partial'),
    status: { type: DataTypes.ENUM('draft', 'published', 'unpublished'), defaultValue: 'draft' },
    publishedAt: DataTypes.DATE(3),
    publishedBy: DataTypes.INTEGER.UNSIGNED,
  },
  { sequelize, tableName: 'price_lists' },
);

export class PriceImport extends Model<InferAttributes<PriceImport>, InferCreationAttributes<PriceImport>> {
  declare id: CreationOptional<number>;
  declare priceListId: ForeignKey<number>;
  declare originalName: string;
  /** Relatif terhadap STORAGE_DIR. */
  declare filePath: string;
  declare status: CreationOptional<ImportBatch['status']>;
  declare mappingJson: CreationOptional<{ columns: string[]; samples: string[][]; headerRow: number; mapping: ImportMapping | null } | null>;
  declare summaryJson: CreationOptional<ImportSummary | null>;
  declare errorMessage: CreationOptional<string | null>;
  declare createdBy: ForeignKey<number | null>;
  declare committedAt: CreationOptional<Date | null>;
  declare createdAt: CreationOptional<Date>;
}
PriceImport.init(
  {
    id,
    priceListId: DataTypes.INTEGER.UNSIGNED,
    originalName: DataTypes.STRING(255),
    filePath: DataTypes.STRING(255),
    status: { type: DataTypes.ENUM('uploaded', 'validating', 'ready', 'committed', 'failed'), defaultValue: 'uploaded' },
    mappingJson: DataTypes.JSON,
    summaryJson: DataTypes.JSON,
    errorMessage: DataTypes.STRING(500),
    createdBy: DataTypes.INTEGER.UNSIGNED,
    committedAt: DataTypes.DATE(3),
    createdAt: DataTypes.DATE(3),
  },
  { sequelize, tableName: 'import_batches' },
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
