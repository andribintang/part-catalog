import { type Settings, settingsSchema } from '@pkh/shared';
import type { Transaction } from 'sequelize';
import { env } from '../config/env.ts';
import { SystemSetting } from '../database/models.ts';

const PREFIX = 'app.';
export type BrandImage = 'logo' | 'icon';

export interface AppSettings extends Settings {
  /** Nama file di storage/images/branding, tanpa akhiran ukuran. */
  images: Record<BrandImage, string | null>;
}

export async function loadSettings(transaction?: Transaction): Promise<AppSettings> {
  const rows = await SystemSetting.findAll({ transaction: transaction ?? null });
  const saved = new Map(rows.map((r) => [r.key, r.valueJson]));
  const values: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(settingsSchema.shape)) {
    // Nilai lama yang tidak lagi sah tidak boleh menjatuhkan seluruh aplikasi.
    const result = field.safeParse(saved.get(PREFIX + key));
    values[key] = result.success ? result.data : field.parse(undefined);
  }
  const image = (name: BrandImage) => {
    const key = saved.get(`branding.${name}`);
    return typeof key === 'string' ? key : null;
  };
  return { ...(values as Settings), images: { logo: image('logo'), icon: image('icon') } };
}

export async function saveSettings(values: Partial<Settings>, transaction: Transaction) {
  for (const [key, valueJson] of Object.entries(values)) await SystemSetting.upsert({ key: PREFIX + key, valueJson }, { transaction });
}

export const saveBrandImage = (name: BrandImage, key: string | null, transaction: Transaction) =>
  key ? SystemSetting.upsert({ key: `branding.${name}`, valueJson: key }, { transaction }) : SystemSetting.destroy({ where: { key: `branding.${name}` }, transaction });

/** Pengaturan admin, tetapi tidak pernah melebihi batas server (Nginx dan ruang disk). */
export const uploadMaxMb = async () => Math.min((await loadSettings()).uploadMaxMb ?? env.UPLOAD_MAX_MB, env.UPLOAD_MAX_MB);
