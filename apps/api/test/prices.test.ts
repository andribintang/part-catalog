import type { AdminPartDetail, ImportBatch, ImportRow, PriceListDetail, RoleCode } from '@pkh/shared';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sequelize } from '../src/database/connection.ts';
import { PartCategory, SparePart, SystemSetting } from '../src/database/models.ts';
import { cleanPartNames } from '../src/database/migrations/010-clean-part-names.ts';
import { handlers } from '../src/jobs/handlers.ts';
import { processNextJob } from '../src/jobs/queue.ts';
import { refreshPrices } from '../src/modules/prices/current-prices.ts';
import { cleanName, parseHet, parsePartNumber } from '../src/modules/prices/parse.ts';
import { describePage } from '../src/modules/seo/pages.ts';
import { todayWib } from '../src/services/wib.ts';
import { client, loginAs, makeUser, resetUsers } from './helpers.ts';
import { makeXlsx } from './xlsx.ts';

// Nomor, nama, dan harga di sini rekaan khusus tes.
const LISTS = '/api/v1/admin/price-lists';
const IMPORTS = '/api/v1/admin/imports';

async function reset() {
  for (const table of ['jobs', 'import_batches', 'price_history']) await sequelize.query(`DELETE FROM ${table}`);
  await sequelize.query('UPDATE spare_parts SET current_price_list_id = NULL, superseded_by_id = NULL');
  for (const table of ['price_list_items', 'price_lists', 'spare_parts', 'spare_part_categories']) await sequelize.query(`DELETE FROM ${table}`);
  await SystemSetting.destroy({ where: { key: 'prices.allow_export' } });
  await resetUsers();
}
beforeEach(reset);
afterAll(async () => {
  vi.useRealTimers();
  await reset();
});

async function as(role: RoleCode) {
  await makeUser(role);
  return loginAs(`${role}@uji.test`);
}
type Agent = Awaited<ReturnType<typeof as>>;
const runJobs = async () => {
  while (await processNextJob(handlers));
};
const add = async (agent: Agent, extra: object = {}): Promise<PriceListDetail> =>
  (await agent.post(LISTS).send({ name: 'Harga uji', period: '2025-01', effectiveFrom: '2025-01-01', ...extra }).expect(201)).body.data;
const get = async (agent: Agent, id: number): Promise<PriceListDetail> => (await agent.get(`${LISTS}/${id}`).expect(200)).body.data;
const csv = (rows: (string | number)[][]) => Buffer.from(['Part No;Nama Part;HET;Kategori', ...rows.map((r) => r.join(';'))].join('\n'));

async function upload(agent: Agent, listId: number, data: Buffer, name = 'harga.csv'): Promise<ImportBatch> {
  const res = await agent.post(`${LISTS}/${listId}/imports`).attach('file', data, name).expect(201);
  await runJobs();
  return (await agent.get(`${IMPORTS}/${res.body.data.id}`)).body.data;
}
const rowsOf = async (agent: Agent, id: number): Promise<ImportRow[]> => (await agent.get(`${IMPORTS}/${id}/rows?limit=100`)).body.data;

/** Membuat, mengisi, dan menerbitkan satu daftar. */
async function publishList(agent: Agent, rows: (string | number)[][], extra: object = {}) {
  const { id } = await add(agent, extra);
  const batch = await upload(agent, id, csv(rows));
  await agent.post(`${IMPORTS}/${batch.id}/commit`).send({}).expect(200);
  await runJobs();
  await agent.post(`${LISTS}/${id}/publish`).expect(200);
  return id;
}
const priceOf = async (number: string) => (await client().get(`/api/v1/parts/${number}`)).body.data?.het;

describe('pembacaan isi file', () => {
  it('mengenali berbagai penulisan harga dan menolak yang meragukan', () => {
    for (const v of [12500, '12500', 'Rp 12.500', 'Rp12.500,-', '12,500', '12.500,00', '12,500.00', ' 12500 ']) expect(parseHet(v), String(v)).toBe(12500);
    expect(parseHet('1.250.000')).toBe(1_250_000);
    for (const v of [null, 0, -5, 12.5, '12.5', '12.500.00', '1.25.000', 'gratis', '-', '-500', 9e12]) expect(typeof parseHet(v), String(v)).toBe('string');
  });
  it('menandai Part Number yang dirusak Excel', () => {
    expect(parsePartNumber('uji 000-a01')).toEqual({ norm: 'UJI000A01' });
    expect(parsePartNumber(90123456)).toMatchObject({ norm: '90123456', warning: expect.any(String) });
    for (const v of [null, '9,1E+10', '9.01E+12', 1e20, 'AB', 'ÜJI-0001']) expect(parsePartNumber(v), String(v)).toHaveProperty('error');
  });
});

describe('impor', () => {
  it('membaca xlsx dengan kop di atas tabel sampai tampil di publik', async () => {
    const agent = await as('price_admin');
    const { id } = await add(agent);
    const file = makeXlsx([['DAFTAR HARGA REKAAN'], [], ['No', 'Part Number', 'Description', 'HET (Rp)', 'Kategori'], [1, 'UJI-000-A01', 'PAD CONTOH', 52000, 'Rem'], [2, 'UJI-000-A02', 'KABEL CONTOH', 'Rp 18.500', 'Kabel']]);
    const batch = await upload(agent, id, file, 'harga.xlsx');
    expect(batch).toMatchObject({ status: 'ready', summary: { valid: 2, error: 0, new: 2 } });
    expect(await SparePart.count()).toBe(0);
    await agent.post(`${IMPORTS}/${batch.id}/commit`).send({}).expect(200);
    await runJobs();
    expect((await client().get('/api/v1/prices')).body.data).toEqual([]);
    await agent.post(`${LISTS}/${id}/publish`).expect(200);

    const list = (await client().get('/api/v1/prices?sort=-het')).body.data;
    expect(list.map((p: { partNumber: string; het: number }) => [p.partNumber, p.het])).toEqual([['UJI-000-A01', 52000], ['UJI-000-A02', 18500]]);
    expect((await client().get('/api/v1/prices?q=uji000a02')).body.data).toHaveLength(1);
    expect((await client().get('/api/v1/prices?q=contoh%20pad')).body.data).toHaveLength(1);
    expect((await client().get('/api/v1/prices?category=rem')).body.data).toHaveLength(1);
    expect((await client().get('/api/v1/part-categories')).body.data).toHaveLength(2);
    expect((await client().get('/api/v1/prices/info')).body.data).toMatchObject({ periods: ['2025-01'], effectiveFrom: '2025-01-01' });
  });

  it('nama dengan karakter rusak dipulihkan, saat impor maupun pada data lama', async () => {
    const names = [['┬áCHAIN CONTOH', 'CHAIN CONTOH'], ['PNL CONTOH┬á┬á BARU', 'PNL CONTOH BARU'], ['FRAME CONTOH ┬á', 'FRAME CONTOH'], ['CUTTER (45┬░ IN)', 'CUTTER (45° IN)'], ['HOLDER 31.5├ù17├ù1.75', 'HOLDER 31.5×17×1.75'], ['TUBE #1 É_A', 'TUBE #1 É_A']] as const;
    for (const [broken, fixed] of names) expect(cleanName(broken)).toBe(fixed);

    const agent = await as('price_admin');
    await publishList(agent, names.map(([broken], i) => [`UJI-000-B0${i}`, broken, 1000 + i]));
    const stored = async () => [
      (await SparePart.findAll({ order: ['partNumber'] })).map((p) => p.name),
      (await sequelize.query('SELECT i.name_snapshot AS name FROM price_list_items i JOIN spare_parts p ON p.id = i.spare_part_id ORDER BY p.part_number'))[0].map((r) => (r as { name: string }).name),
    ];
    const expected = names.map(([, fixed]) => fixed);
    expect(await stored()).toEqual([expected, expected]);

    for (const [i, [broken]] of names.entries()) {
      await sequelize.query('UPDATE spare_parts p JOIN price_list_items i ON i.spare_part_id = p.id SET p.name = ?, i.name_snapshot = ? WHERE p.part_number = ?', { replacements: [broken, broken, `UJI-000-B0${i}`] });
    }
    for (const statement of cleanPartNames.up) await sequelize.query(statement);
    expect(await stored()).toEqual([expected, expected]);
    expect(await priceOf('UJI000B03')).toBe(1003);
  });

  it('melaporkan baris gagal, menggabung duplikat sama, dan meminta pilihan untuk duplikat berbeda', async () => {
    const agent = await as('price_admin');
    const { id } = await add(agent);
    const batch = await upload(agent, id, csv([
      ['UJI-000-A01', 'A', 1000], ['UJI000A01', 'A', 1000],
      ['UJI-000-A02', 'B', 2000], ['UJI-000-A02', 'B', 2500],
      ['UJI-000-A03', 'C', 0], ['UJI-000-A04', '', 5000], ['', 'JUDUL KELOMPOK', ''],
    ]));
    expect(batch.summary).toMatchObject({ valid: 1, skipped: 2, error: 4 });
    const rows = await rowsOf(agent, batch.id);
    expect(rows.filter((r) => r.canChoose).map((r) => r.rowNo)).toEqual([4, 5]);
    expect((await agent.post(`${IMPORTS}/${batch.id}/commit`).send({})).body.error.code).toBe('HAS_ERRORS');
    const chosen: ImportBatch = (await agent.post(`${IMPORTS}/${batch.id}/rows/5/choose`).expect(200)).body.data;
    expect(chosen.summary).toMatchObject({ valid: 2, skipped: 3, error: 2 });
    await agent.post(`${IMPORTS}/${batch.id}/commit`).send({ skipErrors: true }).expect(200);
    await runJobs();
    const items = (await agent.get(`${LISTS}/${id}/comparison`)).body.data;
    expect(items.map((i: { partNumber: string; newHet: number }) => [i.partNumber, i.newHet])).toEqual([['UJI-000-A01', 1000], ['UJI-000-A02', 2500]]);
    const report = (await agent.get(`${IMPORTS}/${batch.id}/report`)).text;
    expect(report).toContain('Harga harus lebih dari 0');
  });

  it('status Discontinue mengikuti daftar yang berlaku, dan bertahan bila file berikutnya tidak menyebutkannya', async () => {
    const agent = await as('super_admin');
    const publish = async (period: string, header: string, rows: string[], scope = 'full') => {
      const { id } = await add(agent, { period, effectiveFrom: `${period}-01`, scope });
      const batch = await upload(agent, id, Buffer.from([header, ...rows].join('\n')));
      await agent.post(`${IMPORTS}/${batch.id}/commit`).send({}).expect(200);
      await runJobs();
      await agent.post(`${LISTS}/${id}/publish`).expect(200);
      return { id, batch };
    };
    const statusOf = async (n: string) => (await client().get(`/api/v1/parts/${n}`)).body.data.isDiscontinued;
    const HEADER = 'Part Number;Part Name;HET;Status Aktif';
    const first = await publish('2025-01', HEADER, ['UJI-000-A01;A;1000;Aktif', 'UJI-000-A02;B;2000;Discontinue', 'UJI-000-A03;C;3000;Entah', 'UJI-000-A04;D;4000;Discontinue', 'UJI-000-A04;D;4000;Aktif']);
    expect(first.batch).toMatchObject({ mapping: { status: 3 }, summary: { valid: 3, warning: 1, skipped: 1, discontinued: 1 } });
    expect((await rowsOf(agent, first.batch.id)).find((r) => r.status === 'warning')!.message).toContain('Entah');
    expect(await Promise.all(['A01', 'A02', 'A03', 'A04'].map((n) => statusOf(`UJI000${n}`)))).toEqual([false, true, false, false]);
    expect((await agent.get('/api/v1/admin/parts?status=discontinued')).body.data).toHaveLength(1);
    const numbers = async (query: string) => (await agent.get(`/api/v1/admin/parts?${query}`)).body.data.map((p: { partNumber: string }) => p.partNumber.slice(-3));
    expect(await numbers('hideDiscontinued=1&sort=-het')).toEqual(['A04', 'A03', 'A01']);
    expect(await numbers('sort=-number')).toEqual(['A04', 'A03', 'A02', 'A01']);
    expect((await client().get('/api/v1/prices?period=2025-01&q=a02')).body.data[0].isDiscontinued).toBe(true);

    // Tanpa kolom status: harga berubah, statusnya tetap.
    await publish('2025-02', 'Part Number;Part Name;HET', ['UJI-000-A01;A;1100', 'UJI-000-A02;B;2200']);
    expect([await priceOf('UJI000A02'), await statusOf('UJI000A02')]).toEqual([2200, true]);
    const third = await publish('2025-03', HEADER, ['UJI-000-A01;A;1100;Discontinue', 'UJI-000-A02;B;2200;Aktif'], 'partial');
    expect([await statusOf('UJI000A01'), await statusOf('UJI000A02')]).toEqual([true, false]);
    // Harga yang sama pun tetap memperbarui status, dan pembatalan mengembalikannya.
    await agent.post(`${LISTS}/${third.id}/unpublish`).expect(200);
    expect([await statusOf('UJI000A01'), await statusOf('UJI000A02')]).toEqual([false, true]);
    await refreshPrices();
    expect(await statusOf('UJI000A02')).toBe(true);
  });

  it('nomor di kolom nama part Discontinue menjadi tautan pengganti sampai nomor terbaru', async () => {
    const agent = await as('super_admin');
    const { id } = await add(agent);
    const batch = await upload(agent, id, Buffer.from(['Part Number;Part Name;HET;Status', 'UJI00001;UJI00002;100;Discontinue', 'UJI00002;UJI-00003;100;Discontinue', 'UJI00003;PAD BARU;100;Aktif',
      'UJI00004;UJI00005;100;Discontinue', 'UJI00005;UJI00004;100;Discontinue', 'UJI00006;UJI99999;100;Discontinue', 'UJI00007;UJI00003;100;Aktif', 'UJI00008;UJI00008;100;Discontinue'].join('\n')));
    await agent.post(`${IMPORTS}/${batch.id}/commit`).send({}).expect(200);
    await runJobs();
    await agent.post(`${LISTS}/${id}/publish`).expect(200);
    const of = async (n: number) => (await client().get(`/api/v1/parts/UJI0000${n}`)).body.data.replacements.map((r: { partNumber: string }) => r.partNumber);
    expect(await of(1)).toEqual(['UJI00002', 'UJI00003']);
    // Saling menunjuk berhenti, nomor tak terdaftar dan part aktif tidak ditautkan.
    expect([await of(4), await of(5), await of(6), await of(7), await of(8)]).toEqual([['UJI00005'], ['UJI00004'], [], [], []]);
    const row = (await client().get('/api/v1/search?q=UJI00001')).body.data.parts[0];
    expect(row.replacements.at(-1)).toEqual({ partNumber: 'UJI00003', name: 'PAD BARU', isDiscontinued: false });
    expect((await client().get('/api/v1/prices?q=UJI00001')).body.data[0].replacements).toHaveLength(2);
    expect((await describePage('/part/UJI00001', new URLSearchParams())).title).toBe('UJI00001 Digantikan oleh UJI00003');

    // Pilihan admin mengalahkan isi file.
    const part = (await agent.get('/api/v1/admin/parts?q=UJI00001')).body.data[0];
    await agent.patch(`/api/v1/admin/parts/${part.id}`).send({ supersededBy: 'UJI00007' }).expect(200);
    expect(await of(1)).toEqual(['UJI00007']);
  });

  it('meminta pemetaan kolom bila judulnya tidak dikenal, lalu mengingatnya bulan berikutnya', async () => {
    const agent = await as('price_admin');
    const { id } = await add(agent);
    const file = (price: number) => Buffer.from(`Alfa,Beta,Gama\nUJI-000-A01,PAD,${price}\n`);
    const batch = await upload(agent, id, file(1000));
    expect(batch).toMatchObject({ status: 'uploaded', columns: ['Alfa', 'Beta', 'Gama'], mapping: null });
    expect((await agent.patch(`${IMPORTS}/${batch.id}/mapping`).send({ partNumber: 0, het: 0 })).status).toBe(422);
    await agent.patch(`${IMPORTS}/${batch.id}/mapping`).send({ partNumber: 0, name: 1, het: 2 }).expect(200);
    await runJobs();
    await agent.post(`${IMPORTS}/${batch.id}/commit`).send({}).expect(200);
    await runJobs();
    expect((await upload(agent, id, file(2000))).status).toBe('ready');
  });

  it('mendeteksi nol di depan yang hilang', async () => {
    const agent = await as('price_admin');
    await publishList(agent, [['0123456789', 'BAUT', 500]]);
    const { id } = await add(agent);
    const batch = await upload(agent, id, makeXlsx([['Part No', 'HET'], [123456789, 600]]), 'a.xlsx');
    expect((await rowsOf(agent, batch.id))[0]).toMatchObject({ status: 'error', message: expect.stringContaining('0123456789') });
  });

  it('menolak file yang isinya bukan Excel atau CSV', async () => {
    const agent = await as('price_admin');
    const { id } = await add(agent);
    for (const [data, name] of [[Buffer.from('teks'), 'a.xlsx'], [Buffer.from([0, 1, 2, 3, 4]), 'a.csv'], [Buffer.from('a'), 'a.exe']] as const) {
      expect((await agent.post(`${LISTS}/${id}/imports`).attach('file', data, name)).body.error.code).toBe('INVALID_FILE');
    }
    const broken = await upload(agent, id, Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.alloc(50)]), 'b.xlsx');
    expect(broken).toMatchObject({ status: 'failed', error: expect.stringContaining('tidak dapat dibaca') });
  });
});

describe('perubahan harga dan riwayat', () => {
  it('membandingkan bulan baru dengan yang lama, dan unpublish mengembalikan harga lama', async () => {
    const agent = await as('price_admin');
    await publishList(agent, [['UJI-000-A01', 'A', 1000], ['UJI-000-A02', 'B', 2000], ['UJI-000-A03', 'C', 3000], ['UJI-000-A04', 'D', 4000]]);
    const february = await publishList(agent, [['UJI-000-A01', 'A', 1500], ['UJI-000-A02', 'B', 1900], ['UJI-000-A03', 'C', 3000], ['UJI-000-A05', 'E', 5000]], { period: '2025-02', effectiveFrom: '2025-02-01' });

    expect((await get(agent, february)).comparison).toEqual({ up: 1, down: 1, same: 1, new: 1, missing: 1, large: 1 });
    const [up] = (await agent.get(`${LISTS}/${february}/comparison?kind=up`)).body.data;
    expect(up).toMatchObject({ partNumber: 'UJI-000-A01', oldHet: 1000, newHet: 1500, diffAmount: 500, diffPercent: 50 });
    const [missing] = (await agent.get(`${LISTS}/${february}/comparison?kind=missing`)).body.data;
    expect(missing).toMatchObject({ partNumber: 'UJI-000-A04', oldHet: 4000, newHet: null });
    // Part yang hilang dari file terbaru tetap tampil dengan harga terakhirnya.
    expect(await priceOf('UJI000A04')).toBe(4000);
    expect((await client().get('/api/v1/prices?period=2025-01&q=a01')).body.data[0].het).toBe(1000);

    await agent.post(`${LISTS}/${february}/unpublish`).expect(200);
    expect(await priceOf('uji-000-a01')).toBe(1000);
    expect(await priceOf('UJI000A05')).toBeNull();
    const part = await SparePart.findOne({ where: { partNumberNorm: 'UJI000A01' }, rejectOnEmpty: true });
    const { priceHistory }: AdminPartDetail = (await agent.get(`/api/v1/admin/parts/${part.id}`)).body.data;
    expect(priceHistory.map((h) => [h.action, h.oldHet, h.newHet, h.diffPercent])).toEqual([
      ['unpublish', 1500, 1000, -33.33],
      ['publish', 1000, 1500, 50],
      ['publish', null, 1000, null],
    ]);
    expect((await agent.delete(`${LISTS}/${february}`)).body.error.code).toBe('HAS_HISTORY');
    expect((await agent.delete(`/api/v1/admin/parts/${part.id}`)).body.error.code).toBe('IN_USE');
  });

  it('daftar yang dipublikasikan terakhir menang bila tanggal berlakunya sama', async () => {
    const agent = await as('price_admin');
    await publishList(agent, [['UJI-000-A01', 'A', 1000]]);
    await publishList(agent, [['UJI-000-A01', 'A', 1100]], { scope: 'partial' });
    expect(await priceOf('UJI000A01')).toBe(1100);
  });

  it('harga terjadwal baru berlaku pada tanggalnya menurut WIB', async () => {
    const agent = await as('price_admin');
    await publishList(agent, [['UJI-000-A01', 'A', 1000]]);
    const id = await publishList(agent, [['UJI-000-A01', 'A', 1200]], { period: '2099-01', effectiveFrom: '2099-01-01' });
    expect(await priceOf('UJI000A01')).toBe(1000);
    expect((await get(agent, id)).scheduled).toBe(true);
    expect((await client().get('/api/v1/prices/info')).body.data.periods).toEqual(['2025-01']);
    vi.useFakeTimers({ now: new Date('2098-12-31T16:59:00Z'), toFake: ['Date'] });
    await refreshPrices();
    const before = await SparePart.findAll({ attributes: ['id'], where: sequelize.literal('current_het = 1200') });
    vi.setSystemTime(new Date('2098-12-31T17:01:00Z'));
    expect(todayWib()).toBe('2099-01-01');
    await refreshPrices();
    const after = await SparePart.findAll({ attributes: ['id'], where: sequelize.literal('current_het = 1200') });
    vi.useRealTimers();
    expect([before.length, after.length]).toEqual([0, 1]);
  });

  it('input manual membuat part baru, dan koreksi pada daftar terbit tercatat', async () => {
    const agent = await as('price_admin');
    const { id } = await add(agent);
    const put = (body: object) => agent.put(`${LISTS}/${id}/items`).send(body);
    expect((await put({ partNumber: 'UJI-1', het: 100 })).body.error.code).toBe('NEW_PART');
    expect((await put({ partNumber: 'UJI-1', name: 'BAUT', het: 10.5 })).body.error.fields.het).toBeTruthy();
    await put({ partNumber: 'uji-1', name: 'BAUT', het: 100 }).expect(204);
    expect((await agent.post(`${LISTS}/${id}/publish`)).status).toBe(200);
    await put({ partNumber: 'UJI1', het: 150 }).expect(204);
    expect(await priceOf('UJI1')).toBe(150);
    const [[last]] = (await sequelize.query('SELECT action, old_het, new_het FROM price_history ORDER BY id DESC LIMIT 1')) as unknown as [[object]];
    expect(last).toEqual({ action: 'correction', old_het: 100, new_het: 150 });
    expect((await agent.patch(`${LISTS}/${id}`).send({ name: 'Diubah' })).body.error.code).toBe('PUBLISHED');
  });

  it('menonaktifkan part yang hilang hanya atas perintah admin', async () => {
    const agent = await as('price_admin');
    await publishList(agent, [['UJI-000-A01', 'A', 1000], ['UJI-000-A02', 'B', 2000]]);
    const id = await publishList(agent, [['UJI-000-A01', 'A', 1000]], { period: '2025-02', effectiveFrom: '2025-02-01' });
    expect((await agent.post(`${LISTS}/${id}/deactivate-missing`)).body.data.total).toBe(1);
    expect((await client().get('/api/v1/parts/UJI000A02')).status).toBe(404);
    expect(await priceOf('UJI000A01')).toBe(1000);
  });
});

describe('part, unduhan, dan hak akses', () => {
  it('mengelola part dan menolak nomor yang sama walau beda penulisan', async () => {
    const agent = await as('catalog_admin');
    const post = (body: object) => agent.post('/api/v1/admin/parts').send(body);
    const old = (await post({ partNumber: 'uji-000-b01', name: 'LAMA' }).expect(201)).body.data;
    expect(old.partNumber).toBe('UJI-000-B01');
    expect((await post({ partNumber: 'UJI 000 B01', name: 'LAIN' })).status).toBe(409);
    await post({ partNumber: 'UJI-000-B02', name: 'BARU' }).expect(201);
    await agent.patch(`/api/v1/admin/parts/${old.id}`).send({ supersededBy: 'UJI000B02' }).expect(200);
    expect((await client().get('/api/v1/parts/uji000b01')).body.data.replacements).toEqual([{ partNumber: 'UJI-000-B02', name: 'BARU', isDiscontinued: false }]);
    await agent.delete(`/api/v1/admin/parts/${old.id}`).expect(204);
    await agent.post('/api/v1/admin/part-categories').send({ name: 'Rem' }).expect(201);
    expect((await agent.post('/api/v1/admin/part-categories').send({ name: 'rem' })).status).toBe(409);
    expect(await PartCategory.count()).toBe(1);
  });

  it('unduhan publik mengikuti izin admin dan aman dari rumus', async () => {
    const agent = await as('price_admin');
    await publishList(agent, [['UJI-000-A01', '=HYPERLINK(1)', 1000]]);
    expect((await client().get('/api/v1/prices/export')).status).toBe(403);
    await agent.put('/api/v1/admin/price-settings').send({ allowExport: true }).expect(204);
    const res = await client().get('/api/v1/prices/export').expect(200);
    expect(res.text).toContain("UJI-000-A01;'=HYPERLINK(1);;1000;2025-01-01");
  });

  it('membatasi tindakan harga sesuai role', async () => {
    const editor = await as('catalog_admin');
    expect((await editor.post(LISTS).send({})).status).toBe(403);
    expect((await editor.get(LISTS)).status).toBe(200);
    expect((await client().get(`${LISTS}`)).status).toBe(401);
  });
});
