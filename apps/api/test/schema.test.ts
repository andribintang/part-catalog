import { ALL_PERMISSIONS } from '@pkh/shared';
import { QueryTypes } from 'sequelize';
import { afterAll, describe, expect, it } from 'vitest';
import { sequelize } from '../src/database/connection.ts';
import { Permission } from '../src/database/models.ts';
import { client } from './helpers.ts';

const insertPart = (number: string, name: string) =>
  sequelize.query('INSERT INTO spare_parts (part_number, part_number_norm, name) VALUES (?, ?, ?)', {
    replacements: [number, number, name],
  });

afterAll(() => sequelize.query("DELETE FROM spare_parts WHERE part_number_norm LIKE 'UJI%'"));

describe('skema', () => {
  it('menyamakan permission dengan definisi bersama', async () => {
    expect(await Permission.count()).toBe(ALL_PERMISSIONS.length);
  });

  it('mencari nama part secara parsial dan toleran salah ketik lewat ngram', async () => {
    // Nama sengaja penuh huruf "a" dan "i": potongan ini hilang bila stopword aktif.
    await insertPart('UJI1', 'KAIN KACA PIALA');
    await insertPart('UJI2', 'BOTOL');
    const search = (q: string) =>
      sequelize.query<{ n: string }>(
        'SELECT part_number_norm AS n FROM spare_parts WHERE MATCH(name) AGAINST (? IN NATURAL LANGUAGE MODE) ORDER BY MATCH(name) AGAINST (?) DESC',
        { replacements: [q, q], type: QueryTypes.SELECT },
      );
    for (const q of ['kaca', 'pial', 'kian kaca']) expect((await search(q))[0]?.n).toBe('UJI1');
  });

  it('menolak Part Number ganda', async () => {
    await insertPart('UJI9', 'SATU');
    await expect(insertPart('UJI9', 'DUA')).rejects.toThrow();
  });
});

describe('endpoint publik', () => {
  it('memberi konfigurasi dan kategori tanpa login', async () => {
    const config = await client().get('/api/v1/config');
    expect(config.body.data).toMatchObject({ appName: 'PART KATALOG HONDA', lastPriceUpdate: null });
    const categories = await client().get('/api/v1/categories');
    expect(categories.body.data).toHaveLength(5);
    expect(categories.body.data[0]).toMatchObject({ slug: 'matic', modelCount: 0 });
  });

  it('memberi 404 berbentuk JSON untuk alamat API yang salah', async () => {
    const res = await client().get('/api/v1/tidak-ada');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
