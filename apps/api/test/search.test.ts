import type { SearchResult } from '@pkh/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sequelize } from '../src/database/connection.ts';
import { Catalog, CatalogVersion, MotorcycleCategory, MotorcycleModel, SparePart } from '../src/database/models.ts';
import { matchParts } from '../src/jobs/match-parts.ts';
import { typoDistance } from '../src/modules/search/words.ts';
import { findPartNumbers } from '../src/services/find-part-numbers.ts';
import { client, loginAs, makeUser, resetUsers } from './helpers.ts';

// Nomor dan nama di sini rekaan khusus tes.
async function reset() {
  for (const table of ['jobs', 'import_batches', 'price_history']) await sequelize.query(`DELETE FROM ${table}`);
  await sequelize.query('UPDATE spare_parts SET current_price_list_id = NULL');
  for (const table of ['price_list_items', 'price_lists', 'spare_parts']) await sequelize.query(`DELETE FROM ${table}`);
  await Catalog.update({ currentVersionId: null }, { where: {} });
  for (const table of ['catalog_versions', 'catalogs', 'motorcycle_variants', 'motorcycle_models']) await sequelize.query(`DELETE FROM ${table}`);
  await resetUsers();
}
const search = async (q: string): Promise<SearchResult> => (await client().get('/api/v1/search').query({ q }).expect(200)).body.data;
const numbers = async (q: string) => (await search(q)).parts.map((p) => p.partNumber);
let versionId: number;
let catalogId: number;

beforeAll(async () => {
  await reset();
  const category = await MotorcycleCategory.findOne({ where: { slug: 'matic' }, rejectOnEmpty: true });
  const base = { modelCode: null, engineCc: null, yearStart: null, yearEnd: null, isActive: true, categoryId: category.id };
  const model = await MotorcycleModel.create({ ...base, name: 'Contoh 125', slug: 'contoh-125' });
  await MotorcycleModel.create({ ...base, name: 'Contoh 150', slug: 'contoh-150' });
  await MotorcycleModel.create({ ...base, name: 'Rahasia 125', slug: 'rahasia-125', isActive: false });
  const part = (partNumber: string, name: string, isActive = true) =>
    SparePart.create({ partNumber, partNumberNorm: partNumber.replaceAll('-', ''), name, categoryId: null, supersededById: null, isActive });
  await part('06455-UJI-930', 'PAD SET, FR BRAKE');
  await part('06435-UJI-930', 'PAD SET, RR BRAKE');
  await part('17910-UJ0-900', 'CABLE COMP, THROTTLE');
  await part('99999-UJI-000', 'PAD NONAKTIF', false);
  const catalog = await Catalog.create({ modelId: model.id, title: 'Buku Suku Cadang', slug: 'buku-uji', periodStart: null, periodEnd: null, status: 'published', allowDownload: true, publishedAt: new Date() });
  const version = await CatalogVersion.create({ catalogId: catalog.id, versionLabel: 'v1', publicId: crypto.randomUUID(), originalName: 'uji.pdf', filePath: 'catalogs/uji', fileSize: 1, sha256: '0'.repeat(64), pageCount: 2, textStatus: 'native', processStatus: 'ready', uploadedBy: null });
  await catalog.update({ currentVersionId: version.id });
  await sequelize.query('INSERT INTO catalog_pages (version_id, page_number, text_content) VALUES ?', {
    replacements: [[[version.id, 1, 'Sampul'], [version.id, 2, '1  06455 - UJI - 930  PAD SET\n2  06435-UJI-930ZA  WARNA LAIN']]],
  });
  versionId = version.id;
  catalogId = catalog.id;
  await matchParts({ versionId });
});
afterAll(reset);

describe('mengenali Part Number di teks', () => {
  const known = new Map(['06455UJI930', '06455UJI930ZA', '12345678', '1234'].map((n) => [n, n]));
  const find = (text: string) => [...findPartNumbers(text, known)];
  it.each([
    ['06455-UJI-930', ['06455UJI930']],
    ['3 06455 - uji - 930 PAD 2', ['06455UJI930']],
    ['(06455UJI930)', ['06455UJI930']],
    ['06455-UJI-930-ZA', ['06455UJI930ZA']],
    ['06455-UJI-930-ZB', []],
    ['X-06455-UJI-930', []],
    ['06455-UJI\n930', []],
    ['12 34', []],
    ['1234 5678', ['12345678']],
  ])('%s', (text, expected) => expect(find(text)).toEqual(expected));
});

describe('pencarian global', () => {
  it('nomor: utuh, awalan, potongan, spasi, dan O/0 yang tertukar', async () => {
    expect(await numbers('06455-UJI-930')).toEqual(['06455-UJI-930']);
    expect(await numbers('06455 uji')).toEqual(['06455-UJI-930']);
    expect(await numbers('uji930')).toEqual(['06435-UJI-930', '06455-UJI-930']);
    expect(await numbers('17910UJO')).toEqual(['17910-UJ0-900']);
  });

  it('nama: urutan kata bebas dan salah ketik diperbaiki', async () => {
    expect(await numbers('brake pad fr')).toEqual(['06455-UJI-930']);
    const typo = await search('brkae pda');
    expect(typo.corrected).toBe('brake pad');
    expect(typo.parts).toHaveLength(2);
    expect((await search('xyzxyz')).parts).toEqual([]);
    expect(await numbers('nonaktif')).toEqual([]);
  });

  it('istilah Indonesia menemukan nama resmi, sebagai kata utuh, dan bisa dipadukan', async () => {
    const extra = ['BATTERY (GTZ6V)', 'COVER, BATTERY', 'BAND COMP., AKIRA', 'PLUG, SPARK', 'BUSH, GUIDE', 'COIL COMP', 'GASKET, OIL PAN'];
    const numbersOf = extra.map((_, i) => `88888-UJ${i}-000`);
    await SparePart.bulkCreate(extra.map((name, i) => ({ partNumber: numbersOf[i]!, partNumberNorm: numbersOf[i]!.replaceAll('-', ''), name })));
    const found = async (q: string) => (await search(q)).parts.map((p) => p.name);
    try {
      expect(await found('kampas rem')).toEqual(['PAD SET, FR BRAKE', 'PAD SET, RR BRAKE']);
      expect(await found('kampas rem depan contoh 125')).toEqual(['PAD SET, FR BRAKE']);
      expect(await found('kampass rem belakang')).toEqual(['PAD SET, RR BRAKE']);
      expect(await found('aki')).toEqual(['BATTERY (GTZ6V)', 'COVER, BATTERY']);
      expect(await found('oli')).toEqual(['GASKET, OIL PAN']);
      const plug = await search('busi');
      expect(plug).toMatchObject({ corrected: null, parts: [{ name: 'PLUG, SPARK' }], synonyms: [{ term: 'busi', matches: ['spark plug'] }] });
      // Tidak ada padanan dan tidak ada barangnya: kosong lebih baik daripada barang lain.
      expect(await found('ban')).toEqual([]);
      expect(await found('bush')).toEqual(['BUSH, GUIDE']);
    } finally {
      await SparePart.destroy({ where: { partNumber: numbersOf } });
    }
  });

  it('istilah dikelola admin dan langsung berlaku', async () => {
    const url = '/api/v1/admin/search-synonyms';
    await makeUser('catalog_admin');
    await makeUser('viewer');
    const agent = await loginAs('catalog_admin@uji.test');
    await client().get(url).expect(401);
    await (await loginAs('viewer@uji.test')).post(url).send({ term: 'gasan', matches: 'throttle' }).expect(403);
    for (const body of [{ term: '--', matches: 'pad' }, { term: 'gasan', matches: ' , ' }, { term: 'satu dua tiga empat lima', matches: 'pad' }]) await agent.post(url).send(body).expect(422);
    expect((await agent.post(url).send({ term: 'Kampas  REM', matches: 'pad' })).body.error.fields.term).toBeTruthy();
    const list = (await agent.post(url).send({ term: 'Tali Gasan', matches: 'Throttle  Cable, , throttle cable' }).expect(201)).body.data as { id: number; term: string; matches: string[] }[];
    const added = list.find((s) => s.term === 'tali gasan')!;
    expect(added.matches).toEqual(['throttle cable']);
    expect(await numbers('tali gasan')).toEqual(['17910-UJ0-900']);
    expect((await client().get('/api/v1/admin/parts')).status).toBe(401);
    expect((await agent.get('/api/v1/admin/parts?q=tali%20gasan')).body.data).toHaveLength(1);
    await agent.put(`${url}/${added.id}`).send({ term: 'tali gasan', matches: 'pad' }).expect(200);
    expect(await numbers('tali gasan')).toHaveLength(2);
    await agent.delete(`${url}/${added.id}`).expect(204);
    expect(await numbers('tali gasan')).toEqual([]);
  });

  it('model: part dari katalognya ikut, dengan halaman katalog', async () => {
    const result = await search('pad contoh 125');
    expect(result.parts.map((p) => p.partNumber)).toEqual(['06455-UJI-930']);
    expect(result.parts[0]).toMatchObject({ models: [{ name: 'Contoh 125' }], catalogPages: [{ slug: 'buku-uji', pages: [2] }] });
    expect(await numbers('pad contoh 150')).toEqual([]);
    const byModel = await search('contoh');
    expect(byModel.models.map((m) => m.name)).toEqual(['Contoh 125', 'Contoh 150']);
    expect(byModel.catalogs.map((c) => c.slug)).toEqual(['buku-uji']);
    expect((await search('rahasia')).models).toEqual([]);
  });

  it('katalog yang tidak terbit tidak bocor lewat pencarian', async () => {
    await Catalog.update({ status: 'draft' }, { where: { id: catalogId } });
    const result = await search('06455-UJI-930');
    expect(result.parts[0]).toMatchObject({ models: [], catalogPages: [] });
    expect((await search('buku')).catalogs).toEqual([]);
    await Catalog.update({ status: 'published' }, { where: { id: catalogId } });
  });

  it('karakter khusus aman dan input terlalu pendek ditolak', async () => {
    for (const q of ['%%', "' OR 1=1 --", '\\_', '😀😀', '...']) expect((await search(q)).parts).toEqual([]);
    await client().get('/api/v1/search').query({ q: 'a' }).expect(422);
  });

  it('pencocokan ulang tidak menggandakan hasil', async () => {
    await matchParts({ versionId: null });
    const [rows] = await sequelize.query('SELECT COUNT(*) AS total FROM catalog_part_refs');
    expect(rows).toEqual([{ total: 1 }]);
  });
});

it('jarak salah ketik', () => {
  expect([typoDistance('brkae', 'brake', 2), typoDistance('kabel', 'kable', 2), typoDistance('pad', 'pad', 1), typoDistance('abc', 'xyz', 2)]).toEqual([1, 1, 0, 3]);
});
