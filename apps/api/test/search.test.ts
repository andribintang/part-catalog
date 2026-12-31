import { type SearchResult, motorUseLabel } from '@pkh/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sequelize } from '../src/database/connection.ts';
import { Catalog, CatalogVersion, MotorcycleCategory, MotorcycleModel, MotorcycleVariant, PriceList, SparePart } from '../src/database/models.ts';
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

  it('daftar harga bisa disaring menurut katalog dan menyembunyikan part discontinue', async () => {
    const id = async (partNumber: string) => (await SparePart.findOne({ where: { partNumber }, rejectOnEmpty: true })).id;
    const [front, rear, cable] = [await id('06455-UJI-930'), await id('06435-UJI-930'), await id('17910-UJ0-900')];
    const list = await PriceList.create({ name: 'Uji', period: '2025-01', effectiveFrom: '2025-01-01', scope: 'full', status: 'published', publishedAt: new Date() });
    await sequelize.query('INSERT INTO price_list_items (price_list_id, spare_part_id, het, name_snapshot) VALUES ?', { replacements: [[front, rear, cable].map((p) => [list.id, p, 1000, 'x'])] });
    await sequelize.query(`UPDATE spare_parts SET current_price_list_id = ${list.id}, current_het = 1000, current_het_from = '2025-01-01' WHERE id IN (${front}, ${rear}, ${cable})`);
    const prices = async (query: object) => {
      const { data, meta } = (await client().get('/api/v1/prices').query(query).expect(200)).body;
      expect(meta.total).toBe(data.length);
      return data.map((p: { partNumber: string }) => p.partNumber).sort();
    };
    try {
      const { catalogs } = (await client().get('/api/v1/prices/info').expect(200)).body.data;
      expect(catalogs).toEqual([{ slug: 'buku-uji', name: 'Buku Suku Cadang', yearStart: null, yearEnd: null }]);
      expect(await prices({})).toHaveLength(3);
      expect(await prices({ catalog: 'buku-uji' })).toEqual(['06455-UJI-930']);
      expect(await prices({ catalog: 'buku-uji', period: '2025-01', q: 'pad' })).toEqual(['06455-UJI-930']);
      expect(await prices({ catalog: 'tidak-ada' })).toEqual([]);

      // Nomor lama di katalog sudah berhenti: penggantinya ikut tampil, dan tetap tampil saat yang discontinue disembunyikan.
      await sequelize.query(`UPDATE spare_parts SET is_discontinued = 1, superseded_by_id = ${rear} WHERE id = ${front}`);
      expect(await prices({ catalog: 'buku-uji' })).toEqual(['06435-UJI-930', '06455-UJI-930']);
      expect(await prices({ catalog: 'buku-uji', hideDiscontinued: 1 })).toEqual(['06435-UJI-930']);
      await makeUser('price_admin');
      const { modelId } = (await Catalog.findByPk(catalogId))!;
      const ofModel = (await (await loginAs('price_admin@uji.test')).get('/api/v1/admin/parts').query({ model: modelId, sort: 'number' }).expect(200)).body;
      expect(ofModel.data.map((p: { partNumber: string }) => p.partNumber)).toEqual(['06435-UJI-930', '06455-UJI-930']);
      expect(ofModel.meta.total).toBe(2);
      expect(await prices({ hideDiscontinued: 1, period: '2025-01' })).toEqual(['06435-UJI-930', '17910-UJ0-900']);
      await Catalog.update({ status: 'draft' }, { where: { id: catalogId } });
      expect(await prices({ catalog: 'buku-uji' })).toEqual([]);
      expect((await client().get('/api/v1/prices/info')).body.data.catalogs).toEqual([]);
    } finally {
      await Catalog.update({ status: 'published' }, { where: { id: catalogId } });
      await sequelize.query('UPDATE spare_parts SET is_discontinued = 0, superseded_by_id = NULL, current_price_list_id = NULL, current_het = NULL, current_het_from = NULL');
      await sequelize.query('DELETE FROM price_list_items');
      await list.destroy();
    }
  });

  it('varian dan judul katalog ikut dikenali tanpa mencampur tipe lain', async () => {
    const { modelId } = await Catalog.findByPk(catalogId, { rejectOnEmpty: true });
    const variant = await MotorcycleVariant.create({ modelId, name: 'Contoh 125 Sporty', variantCode: null, yearStart: null, yearEnd: null, isActive: true });
    try {
      // Katalognya belum dikaitkan ke varian itu, jadi partnya tidak boleh dianggap cocok.
      expect(await numbers('kampas rem contoh sporty')).toEqual([]);
      await sequelize.query(`INSERT INTO catalog_variants (catalog_id, variant_id) VALUES (${catalogId}, ${variant.id})`);
      expect(await numbers('kampas rem contoh sporty')).toEqual(['06455-UJI-930']);
      expect(await numbers('kampas rem suku cadang')).toEqual(['06455-UJI-930']);
      const rear = await SparePart.findOne({ where: { partNumber: '06435-UJI-930' }, rejectOnEmpty: true });
      await sequelize.query(`INSERT INTO spare_part_compatibilities (spare_part_id, variant_id) VALUES (${rear.id}, ${variant.id})`);
      expect(await numbers('kampas rem contoh sporty')).toEqual(['06455-UJI-930', '06435-UJI-930']);
      expect((await search('contoh sporty')).models.map((m) => m.name)).toEqual(['Contoh 125']);
    } finally {
      await sequelize.query(`DELETE FROM catalog_variants WHERE variant_id = ${variant.id}`);
      await sequelize.query(`DELETE FROM spare_part_compatibilities WHERE variant_id = ${variant.id}`);
      await variant.destroy();
    }
  });

  it('tahun di dalam rentang memilih katalog dan varian tahun itu, dan halaman part menyebutkannya', async () => {
    const catalog = await Catalog.findByPk(catalogId, { rejectOnEmpty: true });
    const variant = await MotorcycleVariant.create({ modelId: catalog.modelId, name: 'All New Contoh 125', variantCode: null, yearStart: 2014, yearEnd: null, isActive: true });
    await MotorcycleModel.update({ yearStart: 2010 }, { where: { id: catalog.modelId } });
    await catalog.update({ periodStart: 2012, periodEnd: 2014 });
    const rear = await SparePart.findOne({ where: { partNumber: '06435-UJI-930' }, rejectOnEmpty: true });
    await sequelize.query(`INSERT INTO spare_part_compatibilities (spare_part_id, variant_id) VALUES (${rear.id}, ${variant.id})`);
    try {
      const at = async (year: number) => {
        const { parts, catalogs, models } = await search(`contoh ${year}`);
        return [parts.map((p) => p.partNumber).sort(), catalogs.length, models.length];
      };
      expect(await at(2013)).toEqual([['06455-UJI-930'], 1, 1]);
      expect(await at(2014)).toEqual([['06435-UJI-930', '06455-UJI-930'], 1, 1]);
      expect(await at(2020)).toEqual([['06435-UJI-930'], 0, 1]);
      expect(await at(2009)).toEqual([[], 0, 0]);
      expect(await numbers('kampas rem contoh 125 2013')).toEqual(['06455-UJI-930']);
      // Tahun saja tidak menunjuk motor mana pun.
      expect(await search('2013')).toMatchObject({ parts: [], models: [], catalogs: [] });

      const uses = async (number: string) => (await client().get(`/api/v1/parts/${number}`).expect(200)).body.data.models;
      expect(await uses('06455UJI930')).toMatchObject([{ name: 'Contoh 125', uses: [{ name: 'Contoh 125', yearStart: 2012, yearEnd: 2014 }] }]);
      await sequelize.query(`INSERT INTO spare_part_compatibilities (spare_part_id, variant_id) SELECT id, ${variant.id} FROM spare_parts WHERE part_number = '06455-UJI-930'`);
      const both = await uses('06455UJI930');
      expect(both).toHaveLength(1);
      expect(both[0].uses.map(motorUseLabel)).toEqual(['Contoh 125 (2012–2014)', 'All New Contoh 125 (2014–sekarang)']);
    } finally {
      await sequelize.query(`DELETE FROM spare_part_compatibilities WHERE variant_id = ${variant.id}`);
      await variant.destroy();
      await MotorcycleModel.update({ yearStart: null }, { where: { id: catalog.modelId } });
      await catalog.update({ periodStart: null, periodEnd: null });
    }
  });

  it('pengganti ikut motor dan katalog nomor lamanya, termasuk yang bertingkat', async () => {
    const make = (partNumber: string, name: string) => SparePart.create({ partNumber, partNumberNorm: partNumber.replaceAll('-', ''), name });
    const old = await SparePart.findOne({ where: { partNumber: '06455-UJI-930' }, rejectOnEmpty: true });
    await old.update({ name: '06455UJI931' });
    const added = [await make('06455-UJI-931', '06455UJI932'), await make('06455-UJI-932', 'PAD SET, FR BRAKE')];
    await sequelize.query("UPDATE spare_parts SET is_discontinued = 1 WHERE part_number IN ('06455-UJI-930', '06455-UJI-931')");
    try {
      const { parts } = await search('kampas rem contoh 125');
      expect(parts).toMatchObject([{ partNumber: '06455-UJI-932', replaces: ['06455-UJI-931', '06455-UJI-930'], models: [{ name: 'Contoh 125' }], catalogPages: [{ slug: 'buku-uji', pages: [2], number: '06455-UJI-930' }] }]);
      const detail = (await client().get('/api/v1/parts/06455UJI932')).body.data;
      expect(detail).toMatchObject({ replaces: ['06455-UJI-931', '06455-UJI-930'], catalogPages: [{ number: '06455-UJI-930' }] });
      // Pilihan admin memutus tautan dari file harga.
      await old.update({ supersededById: (await SparePart.findOne({ where: { partNumber: '17910-UJ0-900' }, rejectOnEmpty: true })).id });
      expect((await client().get('/api/v1/parts/06455UJI932')).body.data).toMatchObject({ replaces: ['06455-UJI-931'], models: [], catalogPages: [] });
      expect((await client().get('/api/v1/parts/17910UJ0900')).body.data.replaces).toEqual(['06455-UJI-930']);
    } finally {
      await old.update({ name: 'PAD SET, FR BRAKE', supersededById: null });
      await sequelize.query('UPDATE spare_parts SET is_discontinued = 0');
      await SparePart.destroy({ where: { id: added.map((p) => p.id) } });
    }
  });

  it('part per halaman: urut seperti tercetak, dan halaman gambar memakai halaman sesudahnya', async () => {
    const url = '/api/v1/catalogs/buku-uji/pages';
    await sequelize.query('INSERT INTO catalog_pages (version_id, page_number, text_content) VALUES ?', {
      replacements: [[[versionId, 3, '1 17910-UJ0-900 CABLE\n2 06435-UJI-930 PAD\n3 99999-UJI-000 PAD']]],
    });
    await matchParts({ versionId });
    try {
      const page = async (n: number) => {
        const { data } = (await client().get(`${url}/${n}/parts`).expect(200)).body;
        return { page: data.page, parts: data.parts.map((p: { partNumber: string }) => p.partNumber) };
      };
      expect(await page(1)).toEqual({ page: 2, parts: ['06455-UJI-930'] });
      expect(await page(2)).toEqual({ page: 2, parts: ['06455-UJI-930'] });
      expect(await page(3)).toEqual({ page: 3, parts: ['17910-UJ0-900', '06435-UJI-930'] });
      expect(await page(9)).toEqual({ page: 9, parts: [] });
      for (const bad of ['0', 'x', '1.5', '99999999999']) await client().get(`${url}/${bad}/parts`).expect(422);
      await client().get(`/api/v1/admin/catalogs/${catalogId}/versions/${versionId}/pages/2/parts`).expect(401);
      await Catalog.update({ status: 'draft' }, { where: { id: catalogId } });
      await client().get(`${url}/2/parts`).expect(404);
    } finally {
      await Catalog.update({ status: 'published' }, { where: { id: catalogId } });
      await sequelize.query(`DELETE FROM catalog_pages WHERE version_id = ${versionId} AND page_number = 3`);
    }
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
