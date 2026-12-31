import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AdminCatalogDetail, CatalogSpots, PageParts, RoleCode } from '@pkh/shared';
import sharp from 'sharp';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { env } from '../src/config/env.ts';
import { sequelize } from '../src/database/connection.ts';
import { Catalog, CatalogVersion, MotorcycleCategory, MotorcycleModel, MotorcycleVariant, SparePart } from '../src/database/models.ts';
import { handlers } from '../src/jobs/handlers.ts';
import { enqueueMissingSpots, processNextJob, requeueInterrupted } from '../src/jobs/queue.ts';
import { isOcrAvailable } from '../src/services/run-tool.ts';
import { client, loginAs, makeUser, resetUsers } from './helpers.ts';
import { makePdf } from './pdf.ts';

// Teks dan nomor di sini rekaan khusus tes, bukan data katalog sebenarnya.
const ADMIN = '/api/v1/admin/catalogs';
const PAGES = ['Halaman pertama contoh katalog rekaan', 'Tabel komponen\nUJI-000-A01 KAMPAS CONTOH', 'Penutup katalog contoh rekaan saja'];
let modelId: number;

async function reset() {
  await sequelize.query('DELETE FROM jobs');
  await Catalog.update({ currentVersionId: null }, { where: {} });
  await CatalogVersion.destroy({ where: {} });
  await Catalog.destroy({ where: {} });
  await MotorcycleVariant.destroy({ where: {} });
  await MotorcycleModel.destroy({ where: {} });
  await resetUsers();
}
const runJobs = async () => {
  while (await processNextJob(handlers));
};

beforeEach(async () => {
  await reset();
  const category = await MotorcycleCategory.findOne({ where: { slug: 'matic' }, rejectOnEmpty: true });
  const base = { modelCode: null, engineCc: null, yearStart: null, yearEnd: null, isActive: true };
  modelId = (await MotorcycleModel.create({ ...base, categoryId: category.id, name: 'Motor Uji', slug: 'motor-uji' })).id;
});
afterAll(async () => {
  await reset();
  await rm(join(env.STORAGE_DIR, 'catalogs'), { recursive: true, force: true });
  await rm(join(env.STORAGE_DIR, 'images', 'catalogs'), { recursive: true, force: true });
});

async function as(role: RoleCode) {
  await makeUser(role);
  return loginAs(`${role}@uji.test`);
}
type Agent = Awaited<ReturnType<typeof as>>;
const add = async (agent: Agent, extra: object = {}): Promise<AdminCatalogDetail> =>
  (await agent.post(ADMIN).send({ modelId, title: 'Katalog Uji', ...extra }).expect(201)).body.data;
const upload = (agent: Agent, id: number, data: Buffer, versionLabel = 'v1') =>
  agent.post(`${ADMIN}/${id}/versions`).field('versionLabel', versionLabel).attach('file', data, 'katalog.pdf');
const detail = async (agent: Agent, id: number): Promise<AdminCatalogDetail> => (await agent.get(`${ADMIN}/${id}`).expect(200)).body.data;

async function published(agent: Agent) {
  const { id } = await add(agent);
  await upload(agent, id, makePdf(PAGES)).expect(201);
  await runJobs();
  await agent.post(`${ADMIN}/${id}/publish`).expect(200);
  return id;
}

it('gambar sampul menggantikan halaman pertama PDF, dan kembali semula saat dihapus', async () => {
  const agent = await as('catalog_admin');
  const id = await published(agent);
  const cover = async () => (await client().get('/api/v1/catalogs').expect(200)).body.data[0].coverUrl as string;
  const png = (background: string) => sharp({ create: { width: 1600, height: 900, channels: 3, background } }).png().toBuffer();
  const send = (data: Buffer) => agent.post(`${ADMIN}/${id}/photo`).attach('photo', data, 'sampul.png');
  const fileOf = (url: string) => join(env.STORAGE_DIR, 'images', url.replace('/media/', ''));
  const first = await cover();
  expect(first).toMatch(/\/thumbs\/1\.webp$/);
  expect(await detail(agent, id)).toMatchObject({ hasPhoto: false });

  await send(Buffer.from('bukan gambar')).expect(422);
  expect((await agent.post(`${ADMIN}/${id}/photo`)).status).toBe(422);
  expect(await cover()).toBe(first);

  expect((await send(await png('#c00')).expect(200)).body.data.hasPhoto).toBe(true);
  const uploaded = await cover();
  expect((await client().get(uploaded).expect(200)).headers['content-type']).toBe('image/webp');
  // Menyimpan isian lain tidak menghilangkan gambarnya.
  await agent.patch(`${ADMIN}/${id}`).send({ title: 'Judul Baru' }).expect(200);
  expect(await cover()).toBe(uploaded);
  await send(await png('#00c')).expect(200);
  const replaced = await cover();
  expect([existsSync(fileOf(uploaded)), existsSync(fileOf(replaced))]).toEqual([false, true]);

  const editor = await as('editor');
  expect((await editor.delete(`${ADMIN}/${id}/photo`)).status).toBe(403);
  expect((await client().delete(`${ADMIN}/${id}/photo`)).status).toBe(401);
  await agent.delete(`${ADMIN}/${id}/photo`).expect(200);
  expect(await cover()).toBe(first);
  expect(existsSync(fileOf(replaced))).toBe(false);

  await send(await png('#0c0')).expect(200);
  const last = await cover();
  await agent.post(`${ADMIN}/${id}/unpublish`).expect(200);
  await agent.delete(`${ADMIN}/${id}`).expect(204);
  expect(existsSync(fileOf(last))).toBe(false);
});

describe('daftar admin', () => {
  const list = async (agent: Agent, query: object = {}) => (await agent.get(ADMIN).query(query).expect(200)).body.data.map((c: { title: string }) => c.title);
  const variant = (id: number, name: string) => MotorcycleVariant.create({ modelId: id, name, variantCode: null, yearStart: null, yearEnd: null, isActive: true });

  it('bisa disaring menurut varian dan diurutkan', async () => {
    const agent = await as('catalog_admin');
    const [a, b] = [await variant(modelId, 'A'), await variant(modelId, 'B')];
    const first = await add(agent, { title: 'Buku C', variantIds: [a.id] });
    await add(agent, { title: 'Buku A', variantIds: [b.id] });
    await add(agent, { title: 'Buku B' });
    await sequelize.query("INSERT INTO analytics_daily (day, metric, catalog_id, total) VALUES ('2025-01-01', 'catalog', ?, 2), ('2025-01-02', 'catalog', ?, 3)", { replacements: [first.id, first.id] });
    expect(await list(agent)).toEqual(['Buku B', 'Buku A', 'Buku C']);
    expect(await list(agent, { sort: 'oldest' })).toEqual(['Buku C', 'Buku A', 'Buku B']);
    expect(await list(agent, { sort: 'title' })).toEqual(['Buku A', 'Buku B', 'Buku C']);
    expect(await list(agent, { sort: '-title' })).toEqual(['Buku C', 'Buku B', 'Buku A']);
    expect((await list(agent, { sort: '-views' }))[0]).toBe('Buku C');
    expect((await detail(agent, first.id)).views).toBe(5);
    expect(await list(agent, { variant: a.id })).toEqual(['Buku B', 'Buku C']);
    expect((await agent.get(ADMIN).query({ sort: 'k.id' })).status).toBe(422);
  });

  it('tindakan massal memproses yang bisa dan menyebutkan yang gagal', async () => {
    const agent = await as('catalog_admin');
    const ready = await published(agent);
    const { id: empty } = await add(agent, { title: 'Tanpa PDF' });
    const bulk = async (body: object, who = agent) => who.post(`${ADMIN}/bulk`).send(body);
    expect((await bulk({ action: 'unpublish', ids: [ready, ready] })).body.data).toEqual({ done: 1, failed: [] });
    expect((await detail(agent, ready)).status).toBe('draft');
    const { data } = (await bulk({ action: 'publish', ids: [empty, ready, 999_999] })).body;
    expect(data).toMatchObject({ done: 1, failed: [{ id: empty, title: 'Tanpa PDF' }, { id: 999_999 }] });
    expect([(await detail(agent, ready)).status, (await detail(agent, empty)).status]).toEqual(['published', 'draft']);

    const other = await MotorcycleModel.create({ categoryId: 1, name: 'Lain', slug: 'lain', modelCode: null, engineCc: null, yearStart: null, yearEnd: null, isActive: true });
    const v = await variant(other.id, 'X');
    expect((await bulk({ action: 'assign', ids: [ready, empty], modelId, variantIds: [v.id] })).body.data).toMatchObject({ done: 0, failed: [{ id: ready }, { id: empty }] });
    expect((await bulk({ action: 'assign', ids: [ready, empty], modelId: other.id, variantIds: [v.id] })).body.data.done).toBe(2);
    expect(await detail(agent, ready)).toMatchObject({ title: 'Katalog Uji', status: 'published', model: { name: 'Lain' }, variants: [{ name: 'X' }] });

    // Editor hanya boleh mengubah draft, dan tidak boleh mempublikasikan.
    const editor = await as('editor');
    expect((await bulk({ action: 'unpublish', ids: [ready] }, editor)).status).toBe(403);
    expect((await bulk({ action: 'assign', ids: [ready, empty], modelId }, editor)).body.data).toMatchObject({ done: 1, failed: [{ id: ready }] });
    expect((await bulk({ action: 'assign', ids: [empty], modelId }, await as('viewer'))).status).toBe(403);
    expect((await bulk({ action: 'publish', ids: [] })).status).toBe(422);
    expect((await bulk({ action: 'hapus', ids: [ready] })).status).toBe(422);
    expect((await client().post(`${ADMIN}/bulk`).send({ action: 'publish', ids: [ready] })).status).toBe(401);
  });
});

it('file yang berulang kali mematikan worker tidak dicoba selamanya', async () => {
  const agent = await as('catalog_admin');
  const { id } = await add(agent);
  await upload(agent, id, makePdf(PAGES)).expect(201);
  const interrupt = (attempts: number) => sequelize.query("UPDATE jobs SET status = 'running', attempts = ?", { replacements: [attempts] });
  await interrupt(2);
  await requeueInterrupted();
  await interrupt(3);
  expect((await detail(agent, id)).versions[0]!.processStatus).toBe('pending');
  await requeueInterrupted();
  expect((await detail(agent, id)).versions[0]).toMatchObject({ processStatus: 'failed', processError: expect.stringContaining('terlalu berat') });
  expect(await processNextJob(handlers)).toBe(false);
});

describe('alur katalog', () => {
  it('diproses, dipublikasikan, bisa dibaca dan dicari publik, lalu tertutup saat publikasi dibatalkan', async () => {
    const agent = await as('catalog_admin');
    const { id } = await add(agent, { periodStart: 2020 });
    expect((await agent.post(`${ADMIN}/${id}/publish`)).body.error.code).toBe('NOT_READY');
    await upload(agent, id, makePdf(PAGES)).expect(201);
    expect((await detail(agent, id)).versions[0]!.processStatus).toBe('pending');
    await runJobs();
    const ready = await detail(agent, id);
    expect(ready.versions[0]).toMatchObject({ processStatus: 'ready', pageCount: 3, textStatus: 'native', isCurrent: true });

    const { publicId } = (await CatalogVersion.findOne({ where: { catalogId: id }, rejectOnEmpty: true }));
    const fileUrl = `/api/v1/files/catalogs/${publicId}.pdf`;
    expect((await client().get(fileUrl)).status).toBe(404);
    expect((await client().get('/api/v1/catalogs/katalog-uji')).status).toBe(404);

    await agent.post(`${ADMIN}/${id}/publish`).expect(200);
    const doc = (await client().get('/api/v1/catalogs/katalog-uji').expect(200)).body.data.document;
    expect(doc).toMatchObject({ fileUrl, pageCount: 3, textStatus: 'native' });
    expect((await client().get('/api/v1/models/motor-uji')).body.data.catalogs).toHaveLength(1);

    const part = await client().get(fileUrl).set('Range', 'bytes=0-99');
    expect([part.status, part.headers['content-length']]).toEqual([206, '100']);
    expect(part.headers['cache-control']).toContain('immutable');
    const thumb = await client().get(doc.thumbUrl.replace('{page}', '2'));
    expect(thumb.headers['content-type']).toBe('image/webp');
    const missing = await client().get(doc.thumbUrl.replace('{page}', '99'));
    expect([missing.status, missing.headers['cache-control']]).toEqual([404, undefined]);

    for (const q of ['kampas', 'UJI-000-A01', 'uji000a01']) {
      const hits = (await client().get('/api/v1/catalogs/katalog-uji/search').query({ q })).body.data;
      expect(hits).toHaveLength(1);
      expect(hits[0].page).toBe(2);
      expect(hits[0].snippet).toContain('KAMPAS');
    }
    expect((await client().get('/api/v1/catalogs/katalog-uji/search').query({ q: '%%' })).body.data).toEqual([]);

    await agent.post(`${ADMIN}/${id}/unpublish`).expect(200);
    expect((await client().get(fileUrl)).status).toBe(404);
  });

  it('contoh nomor di halaman petunjuk tidak dianggap part motor ini, dan awalnya bisa dikoreksi', async () => {
    const agent = await as('catalog_admin');
    const editor = await as('viewer');
    const numbers = ['99999UJIA01', '99999UJIA02'];
    await SparePart.bulkCreate(numbers.map((n) => ({ partNumber: n, partNumberNorm: n, name: 'CONTOH', categoryId: null, supersededById: null, isActive: true })));
    try {
      const { id } = await add(agent);
      const pages = ['DAFTAR ISI\nKELOMPOK MESIN 2\nKELOMPOK RANGKA 3', 'Cara mencari part\nKELOMPOK MESIN\nE-2 99999-UJI-A01', 'KELOMPOK MESIN\nE-1 PENUTUP CONTOH', 'E-1 PENUTUP CONTOH\n1 99999-UJI-A02 CONTOH'];
      await upload(agent, id, makePdf(pages)).expect(201);
      await runJobs();
      const version = (await detail(agent, id)).versions[0]!;
      expect(version).toMatchObject({ partsFromPage: 3, partCount: 1 });

      const url = `${ADMIN}/${id}/versions/${version.id}`;
      await editor.patch(url).send({ partsFromPage: 1 }).expect(403);
      for (const partsFromPage of [0, 5, 'x']) await agent.patch(url).send({ partsFromPage }).expect(422);
      await agent.patch(url).send({ partsFromPage: 1 }).expect(200);
      await runJobs();
      expect((await detail(agent, id)).versions[0]).toMatchObject({ partsFromPage: 1, partCount: 2 });
    } finally {
      await SparePart.destroy({ where: { partNumberNorm: numbers } });
    }
  });

  it('angka di gambar dan baris daftarnya dikenali, termasuk daftar yang bersambung', async () => {
    const agent = await as('catalog_admin');
    const numbers = ['99999UJIB01', '99999UJIB12'];
    await SparePart.bulkCreate(numbers.map((n) => ({ partNumber: n, partNumberNorm: n, name: 'CONTOH', categoryId: null, supersededById: null, isActive: true })));
    try {
      const { id } = await add(agent);
      const pages = [
        // 77 dan 11 tidak ada di daftar, jadi bukan penunjuk part; 11 juga tidak boleh terbaca sebagai 1.
        { title: 'F-7 PENUTUP', marks: [[1, 100, 600], [12, 300, 650], [12, 400, 550], [77, 200, 450], [11, 300, 520]], rows: [['1', '99999-UJI-B01', 'PENUTUP']] },
        { title: 'F-7 PENUTUP', marks: [], rows: [['', '99999-UJI-B11', 'PILIHAN LAIN'], ['12', '99999-UJI-B12', 'BAUT'], ['2', '99999-UJI-B02', 'CONTOH']] },
        { title: 'F-8 CONTOH', marks: [[2, 100, 600]], rows: [['2', '99999-UJI-B02', 'CONTOH']] },
      ] satisfies Parameters<typeof makePdf>[0];
      await upload(agent, id, makePdf(pages)).expect(201);
      await runJobs();
      const version = (await detail(agent, id)).versions[0]!;
      expect(version).toMatchObject({ refsTotal: 4, refsFound: 3 });

      const adminUrl = `${ADMIN}/${id}/versions/${version.id}/spots`;
      const spots: CatalogSpots = (await agent.get(adminUrl).expect(200)).body.data;
      expect((await client().get(adminUrl)).status).toBe(401);
      expect((await client().get('/api/v1/catalogs/katalog-uji/spots')).status).toBe(404);
      expect(spots[1]!.group).toBe('F-7');
      expect(spots[1]!.marks.map(([ref]) => ref).sort()).toEqual([1, 12, 12]);
      const [, x, y, w, h] = spots[1]!.marks.find(([ref]) => ref === 1)!;
      expect(Math.abs((x + w / 2) * 595 - 101.8)).toBeLessThan(1.5);
      expect(Math.abs((1 - y - h / 2) * 842 - 602.2)).toBeLessThan(1.5);
      // Baris tanpa angka di awal halaman sambungan melanjutkan angka sebelumnya.
      expect(spots[2]!.rows.map(([ref, number]) => [ref, number])).toEqual([[1, '99999-UJI-B11'], [12, '99999-UJI-B12'], [2, '99999-UJI-B02']]);

      await agent.post(`${ADMIN}/${id}/publish`).expect(200);
      const doc = (await client().get('/api/v1/catalogs/katalog-uji')).body.data.document;
      expect((await client().get(`/api/v1${doc.spotsPath}`).expect(200)).body.data).toEqual(spots);
      const parts = async (page: number): Promise<PageParts> => (await client().get(`/api/v1/catalogs/katalog-uji/pages/${page}/parts`).expect(200)).body.data;
      for (const page of [1, 2]) {
        const list = await parts(page);
        expect([list.page, list.pages, list.parts.map((p) => p.partNumber)]).toEqual([page, [1, 2], numbers]);
      }
      expect(await parts(3)).toEqual({ page: 3, pages: [], parts: [] });

      // Katalog dari sebelum fitur ini diperiksa sekali saat worker menyala.
      await sequelize.query('UPDATE catalog_pages SET spots = NULL');
      await CatalogVersion.update({ refsTotal: null, refsFound: null }, { where: { id: version.id } });
      await enqueueMissingSpots();
      await enqueueMissingSpots();
      expect(await processNextJob(handlers)).toBe(true);
      expect(await processNextJob(handlers)).toBe(false);
      expect((await agent.get(adminUrl)).body.data).toEqual(spots);
    } finally {
      await SparePart.destroy({ where: { partNumberNorm: numbers } });
    }
  });

  it('mengganti PDF tanpa mengganggu versi terbit sampai versi baru dipilih', async () => {
    const agent = await as('catalog_admin');
    const id = await published(agent);
    const before = (await client().get('/api/v1/catalogs/katalog-uji')).body.data.document.fileUrl;
    expect((await upload(agent, id, makePdf(PAGES), 'v2')).body.error.fields.file).toContain('v1');
    expect((await upload(agent, id, makePdf([...PAGES, 'Tambahan']), 'v1')).body.error.fields.versionLabel).toBeTruthy();
    await upload(agent, id, makePdf([...PAGES, 'Tambahan']), 'v2').expect(201);
    await runJobs();
    expect((await client().get('/api/v1/catalogs/katalog-uji')).body.data.document.fileUrl).toBe(before);

    const v2 = (await detail(agent, id)).versions.find((v) => v.versionLabel === 'v2')!;
    await agent.post(`${ADMIN}/${id}/versions/${v2.id}/activate`).expect(200);
    const after = (await client().get('/api/v1/catalogs/katalog-uji')).body.data.document;
    expect(after.fileUrl).not.toBe(before);
    expect(after.pageCount).toBe(4);
    expect((await client().get(before)).status).toBe(404);
    expect((await agent.delete(`${ADMIN}/${id}/versions/${v2.id}`)).body.error.code).toBe('IN_USE');
  });

  it('menolak unduhan bila dimatikan admin', async () => {
    const agent = await as('catalog_admin');
    const id = await published(agent);
    const { downloadUrl, fileUrl } = (await client().get('/api/v1/catalogs/katalog-uji')).body.data.document;
    expect((await client().get(downloadUrl)).headers['content-disposition']).toContain('katalog-uji.pdf');
    await agent.patch(`${ADMIN}/${id}`).send({ allowDownload: false }).expect(200);
    expect((await client().get('/api/v1/catalogs/katalog-uji')).body.data.document.downloadUrl).toBeNull();
    expect((await client().get(`${fileUrl}?unduh=1`)).status).toBe(403);
  });

  it('menghapus katalog beserta filenya hanya setelah publikasi dibatalkan', async () => {
    const agent = await as('catalog_admin');
    const id = await published(agent);
    const folder = join(env.STORAGE_DIR, 'catalogs', String(id));
    expect(existsSync(folder)).toBe(true);
    expect((await agent.delete(`${ADMIN}/${id}`)).body.error.code).toBe('PUBLISHED');
    await agent.post(`${ADMIN}/${id}/unpublish`).expect(200);
    await agent.delete(`${ADMIN}/${id}`).expect(204);
    expect([await CatalogVersion.count(), existsSync(folder)]).toEqual([0, false]);
  });
});

describe('file bermasalah', () => {
  it('menolak file yang bukan PDF saat diunggah', async () => {
    const agent = await as('catalog_admin');
    const { id } = await add(agent);
    expect((await upload(agent, id, Buffer.from('bukan pdf'))).body.error.code).toBe('INVALID_PDF');
    expect((await agent.post(`${ADMIN}/${id}/versions`).field('versionLabel', 'v1')).status).toBe(422);
    expect(await CatalogVersion.count()).toBe(0);
  });

  it('melaporkan PDF rusak dan PDF terkunci dengan alasan yang jelas', async () => {
    const agent = await as('catalog_admin');
    const { id } = await add(agent);
    const dir = mkdtempSync(join(tmpdir(), 'pkh-'));
    writeFileSync(join(dir, 'a.pdf'), makePdf(PAGES));
    execFileSync('qpdf', ['--encrypt', 'rahasia', 'rahasia', '256', '--', join(dir, 'a.pdf'), join(dir, 'b.pdf')]);
    await upload(agent, id, Buffer.from('%PDF-1.4\nrusak'), 'rusak').expect(201);
    await upload(agent, id, readFileSync(join(dir, 'b.pdf')), 'terkunci').expect(201);
    await runJobs();
    const { versions } = await detail(agent, id);
    const errorOf = (label: string) => versions.find((v) => v.versionLabel === label)!;
    expect(errorOf('rusak')).toMatchObject({ processStatus: 'failed', processError: expect.stringContaining('rusak') });
    expect(errorOf('terkunci')).toMatchObject({ processStatus: 'failed', processError: expect.stringContaining('dikunci') });
    await rm(dir, { recursive: true });
  });

  it('menandai hasil scan dan menjalankan OCR bila tersedia', async () => {
    const agent = await as('catalog_admin');
    const { id } = await add(agent);
    await upload(agent, id, makePdf([null, null])).expect(201);
    await runJobs();
    const version = (await detail(agent, id)).versions[0]!;
    expect(version).toMatchObject({ processStatus: 'ready', textStatus: 'none' });
    const res = await agent.post(`${ADMIN}/${id}/versions/${version.id}/ocr`);
    expect(res.status).toBe((await isOcrAvailable()) ? 200 : 409);
    await runJobs();
    // Tidak ada tulisan untuk dibaca, tetapi versi harus tetap bisa dipakai.
    expect((await detail(agent, id)).versions[0]!.processStatus).toBe('ready');
  }, 60_000);
});

describe('hak akses katalog', () => {
  it('editor hanya mengubah draft dan tidak bisa mempublikasikan', async () => {
    const owner = await as('catalog_admin');
    const editor = await as('editor');
    const draft = await add(editor);
    await upload(editor, draft.id, makePdf(PAGES)).expect(201);
    await runJobs();
    expect((await editor.post(`${ADMIN}/${draft.id}/publish`)).status).toBe(403);
    await owner.post(`${ADMIN}/${draft.id}/publish`).expect(200);
    expect((await editor.patch(`${ADMIN}/${draft.id}`).send({ title: 'Diubah' })).status).toBe(403);
    expect((await upload(editor, draft.id, makePdf(['Lain sekali isinya']), 'v2')).status).toBe(403);
    expect((await editor.delete(`${ADMIN}/${draft.id}`)).status).toBe(403);
  });

  it('pratinjau draft hanya untuk pengguna yang login', async () => {
    const agent = await as('catalog_admin');
    const { id } = await add(agent);
    await upload(agent, id, makePdf(PAGES)).expect(201);
    await runJobs();
    const version = (await detail(agent, id)).versions[0]!;
    const preview = (await agent.get(`${ADMIN}/${id}/versions/${version.id}/preview`).expect(200)).body.data;
    const file = await agent.get(preview.fileUrl);
    expect([file.status, file.headers['cache-control']]).toEqual([200, 'private, no-cache']);
    expect((await client().get(preview.fileUrl)).status).toBe(401);
    expect((await (await as('price_admin')).get(preview.fileUrl)).status).toBe(200);
  });

  it('menolak varian milik model lain', async () => {
    const agent = await as('catalog_admin');
    const other = await MotorcycleModel.create({ categoryId: 1, name: 'Lain', slug: 'lain', modelCode: null, engineCc: null, yearStart: null, yearEnd: null, isActive: true });
    const variant = await MotorcycleVariant.create({ modelId: other.id, name: 'X', variantCode: null, yearStart: null, yearEnd: null, isActive: true });
    const res = await agent.post(ADMIN).send({ modelId, title: 'Katalog Uji', variantIds: [variant.id] });
    expect(res.body.error.fields.variantIds).toBeTruthy();
    expect(await Catalog.count()).toBe(0);
  });
});

it('keterangan halaman dikumpulkan, supaya membuka katalog tidak mengunduh seluruh file', async () => {
  const agent = await as('catalog_admin');
  const id = await published(agent);
  const { filePath } = (await CatalogVersion.findOne({ where: { catalogId: id }, rejectOnEmpty: true }));
  const content = readFileSync(join(env.STORAGE_DIR, filePath, 'document.pdf'), 'latin1');
  expect(content).toContain('/ObjStm');
  expect(content).not.toMatch(/\/Type\s*\/Page\b/);
  expect(content).not.toContain('/Linearized');
});
