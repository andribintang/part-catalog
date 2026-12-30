import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { env } from '../src/config/env.ts';
import { sequelize } from '../src/database/connection.ts';
import { ActivityLog, MotorcycleCategory, MotorcycleModel, MotorcycleVariant } from '../src/database/models.ts';
import { client, loginAs, makeUser, resetUsers } from './helpers.ts';

// Semua data di sini rekaan khusus tes, bukan data motor sebenarnya.
const ADMIN = '/api/v1/admin';
const PUBLIC = '/api/v1';
let matic: number;

async function reset() {
  await sequelize.query('DELETE FROM catalogs');
  await MotorcycleVariant.destroy({ where: {} });
  await MotorcycleModel.destroy({ where: {} });
  await MotorcycleCategory.destroy({ where: { slug: ['uji', 'uji-2'] } });
  await MotorcycleCategory.update({ isActive: true }, { where: {} });
  await resetUsers();
}

beforeEach(async () => {
  await reset();
  matic = (await MotorcycleCategory.findOne({ where: { slug: 'matic' }, rejectOnEmpty: true })).id;
});
afterAll(async () => {
  await reset();
  await rm(join(env.STORAGE_DIR, 'images'), { recursive: true, force: true });
});

async function admin(role: 'super_admin' | 'catalog_admin' | 'editor' | 'viewer' | 'price_admin' = 'catalog_admin') {
  await makeUser(role);
  return loginAs(`${role}@uji.test`);
}
type Agent = Awaited<ReturnType<typeof admin>>;
const addModel = async (agent: Agent, extra: object = {}) =>
  (await agent.post(`${ADMIN}/models`).send({ categoryId: matic, name: 'Motor Uji', ...extra }).expect(201)).body.data;

describe('model motor', () => {
  it('dibuat, tampil di publik, lalu hilang saat dinonaktifkan', async () => {
    const agent = await admin();
    const model = await addModel(agent, { modelCode: 'U1', engineCc: 124.8, yearStart: 2020 });
    expect(model).toMatchObject({ slug: 'motor-uji', engineCc: 124.8, isActive: true, photo: null, variants: [] });
    expect((await client().get(`${PUBLIC}/models`)).body.meta.total).toBe(1);
    expect((await client().get(`${PUBLIC}/models/motor-uji`)).body.data.engineCc).toBe(124.8);

    const updated = await agent.patch(`${ADMIN}/models/${model.id}`).send({ isActive: false, name: 'Nama Baru' });
    expect(updated.body.data).toMatchObject({ name: 'Nama Baru', slug: 'motor-uji', engineCc: 124.8, yearStart: 2020 });
    expect((await client().get(`${PUBLIC}/models/motor-uji`)).status).toBe(404);
    expect((await client().get(`${PUBLIC}/models`)).body.meta.total).toBe(0);
    expect(await ActivityLog.count({ where: { action: 'model.updated' } })).toBe(1);
  });

  it('ikut tersembunyi saat kategorinya dinonaktifkan', async () => {
    const agent = await admin();
    await addModel(agent);
    await agent.patch(`${ADMIN}/categories/${matic}`).send({ isActive: false }).expect(200);
    expect((await client().get(`${PUBLIC}/models/motor-uji`)).status).toBe(404);
    expect((await client().get(`${PUBLIC}/models`)).body.meta.total).toBe(0);
  });

  it('memberi slug berbeda untuk nama yang sama', async () => {
    const agent = await admin();
    await addModel(agent);
    expect((await addModel(agent)).slug).toBe('motor-uji-2');
  });

  it.each([
    [{ yearStart: 2022, yearEnd: 2020 }, 'yearEnd'],
    [{ yearEnd: 2020 }, 'yearStart'],
    [{ engineCc: -1 }, 'engineCc'],
    [{ name: ' ' }, 'name'],
    [{ categoryId: 999999 }, 'categoryId'],
  ])('menolak %j', async (extra, field) => {
    const agent = await admin();
    const res = await agent.post(`${ADMIN}/models`).send({ categoryId: matic, name: 'Motor Uji', ...extra });
    expect(res.status).toBe(422);
    expect(Object.keys(res.body.error.fields)).toEqual([field]);
  });

  it('memeriksa tahun terhadap data lama pada perubahan sebagian', async () => {
    const agent = await admin();
    const { id } = await addModel(agent, { yearStart: 2020 });
    expect((await agent.patch(`${ADMIN}/models/${id}`).send({ yearEnd: 2019 })).status).toBe(422);
  });

  it('menyaring menurut kategori, kata kunci, dan tahun', async () => {
    const agent = await admin();
    await addModel(agent, { name: 'Alfa', yearStart: 2015, yearEnd: 2018 });
    await addModel(agent, { name: 'Beta', modelCode: 'ZX9', yearStart: 2017 });
    const names = async (query: string) =>
      (await client().get(`${PUBLIC}/models?${query}`)).body.data.map((m: { name: string }) => m.name);
    expect(await names('year=2017')).toEqual(['Alfa', 'Beta']);
    expect(await names('year=2020')).toEqual(['Beta']);
    expect(await names('q=zx')).toEqual(['Beta']);
    expect(await names('category=sport')).toEqual([]);
    expect(await names('sort=newest')).toEqual(['Beta', 'Alfa']);
  });

  it('terhapus bersama variannya, tetapi ditolak bila sudah punya katalog', async () => {
    const agent = await admin();
    const free = await addModel(agent);
    await agent.post(`${ADMIN}/models/${free.id}/variants`).send({ name: 'Varian A' }).expect(201);
    expect((await agent.delete(`${ADMIN}/models/${free.id}`)).status).toBe(204);
    expect(await MotorcycleVariant.count()).toBe(0);

    const used = await addModel(agent);
    await agent.post(`${ADMIN}/models/${used.id}/variants`).send({ name: 'Varian A' }).expect(201);
    await sequelize.query("INSERT INTO catalogs (model_id, title, slug) VALUES (?, 'Uji', 'uji')", { replacements: [used.id] });
    const res = await agent.delete(`${ADMIN}/models/${used.id}`);
    expect([res.status, res.body.error.code]).toEqual([409, 'IN_USE']);
    expect(await MotorcycleVariant.count()).toBe(1);
  });
});

describe('varian', () => {
  it('menolak duplikat, juga saat tahunnya kosong', async () => {
    const agent = await admin();
    const { id } = await addModel(agent);
    const add = (body: object) => agent.post(`${ADMIN}/models/${id}/variants`).send(body);
    expect((await add({ name: 'Varian A' })).status).toBe(201);
    const duplicate = await add({ name: 'varian a' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.fields.name).toBeTruthy();
    expect((await add({ name: 'Varian A', yearStart: 2021 })).status).toBe(201);
  });

  it('nonaktif tidak tampil di publik', async () => {
    const agent = await admin();
    const { id } = await addModel(agent);
    const variant = (await agent.post(`${ADMIN}/models/${id}/variants`).send({ name: 'Varian A' })).body.data;
    await agent.patch(`${ADMIN}/variants/${variant.id}`).send({ isActive: false }).expect(200);
    const detail = (await client().get(`${PUBLIC}/models/motor-uji`)).body.data;
    expect([detail.variants, detail.variantCount]).toEqual([[], 0]);
    await agent.delete(`${ADMIN}/variants/${variant.id}`).expect(204);
  });
});

describe('kategori', () => {
  it('bisa ditambah, tidak boleh kembar, dan tidak bisa dihapus saat masih berisi model', async () => {
    const agent = await admin();
    const { id } = (await agent.post(`${ADMIN}/categories`).send({ name: 'Uji' }).expect(201)).body.data;
    expect((await agent.post(`${ADMIN}/categories`).send({ name: 'uji' })).status).toBe(409);
    const model = await addModel(agent, { categoryId: id });
    expect((await agent.delete(`${ADMIN}/categories/${id}`)).body.error.code).toBe('IN_USE');
    await agent.delete(`${ADMIN}/models/${model.id}`).expect(204);
    expect((await agent.delete(`${ADMIN}/categories/${id}`)).status).toBe(204);
  });
});

describe('foto', () => {
  const jpeg = () =>
    sharp({ create: { width: 1600, height: 900, channels: 3, background: '#888' } })
      .withExif({ IFD0: { Copyright: 'rahasia-exif' } })
      .jpeg()
      .toBuffer();
  const fileOf = (url: string) => join(env.STORAGE_DIR, 'images', url.replace('/media/', ''));

  it('diubah ke WebP tanpa metadata, dan file lama dihapus saat diganti', async () => {
    const agent = await admin();
    const { id } = await addModel(agent);
    const upload = async () =>
      (await agent.post(`${ADMIN}/models/${id}/photo`).attach('photo', await jpeg(), 'a.jpg').expect(200)).body.data.photo;
    const first = await upload();
    const served = await client().get(first.large).expect(200);
    expect(served.headers['content-type']).toBe('image/webp');
    expect(served.headers['cache-control']).toContain('immutable');
    const meta = await sharp(served.body).metadata();
    expect([meta.width, meta.exif]).toEqual([1200, undefined]);

    const second = await upload();
    expect([existsSync(fileOf(first.small)), existsSync(fileOf(second.small))]).toEqual([false, true]);
    await agent.delete(`${ADMIN}/models/${id}`).expect(204);
    expect(existsSync(fileOf(second.small))).toBe(false);
  });

  it('foto yang sangat rinci pun disimpan di bawah 100 KB', async () => {
    const agent = await admin();
    const { id } = await addModel(agent);
    // Derau acak adalah isi yang paling sulit dikompres.
    const noise = await sharp({ create: { width: 1300, height: 975, channels: 3, background: '#888', noise: { type: 'gaussian', mean: 128, sigma: 60 } } }).jpeg({ quality: 80 }).toBuffer();
    const { photo } = (await agent.post(`${ADMIN}/models/${id}/photo`).attach('photo', noise, 'a.jpg').expect(200)).body.data;
    for (const url of [photo.small, photo.large]) {
      const { body } = await client().get(url).expect(200);
      expect(body.length).toBeLessThanOrEqual(100 * 1024);
      const { width, height } = await sharp(body).metadata();
      expect(width! / height!).toBeCloseTo(4 / 3, 1);
    }
  });

  it('menolak SVG, file palsu, dan file terlalu besar', async () => {
    const agent = await admin();
    const { id } = await addModel(agent);
    const send = (data: Buffer, name: string) => agent.post(`${ADMIN}/models/${id}/photo`).attach('photo', data, name);
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script>alert(1)</script></svg>');
    expect((await send(svg, 'a.jpg')).status).toBe(422);
    expect((await send(Buffer.from('bukan gambar'), 'a.jpg')).status).toBe(422);
    expect((await send((await jpeg()).subarray(0, 900), 'a.jpg')).status).toBe(422);
    expect((await send(Buffer.alloc(6 * 1024 * 1024), 'a.jpg')).status).toBe(413);
    expect((await client().get('/media/../../.env')).status).not.toBe(200);
    expect((await client().get('/media/%2e%2e/%2e%2e/.env')).status).not.toBe(200);
  });
});

describe('hak akses model', () => {
  it('editor hanya bisa mengubah; viewer dan admin harga hanya melihat', async () => {
    const owner = await admin('super_admin');
    const { id } = await addModel(owner);
    for (const [role, edit] of [['editor', 200], ['viewer', 403], ['price_admin', 403]] as const) {
      const agent = await admin(role);
      expect((await agent.get(`${ADMIN}/models/${id}`)).status).toBe(200);
      expect((await agent.patch(`${ADMIN}/models/${id}`).send({ name: 'Diubah' })).status).toBe(edit);
      expect((await agent.post(`${ADMIN}/models`).send({ categoryId: matic, name: 'Lain' })).status).toBe(403);
      expect((await agent.delete(`${ADMIN}/models/${id}`)).status).toBe(403);
      if (edit === 403) expect((await agent.delete(`${ADMIN}/models/${id}/photo`)).status).toBe(403);
    }
  });
});
