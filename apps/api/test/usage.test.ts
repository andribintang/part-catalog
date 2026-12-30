import { randomBytes } from 'node:crypto';
import type { Analytics } from '@pkh/shared';
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WebPushError, generateRequestDetails, generateVAPIDKeys, sendNotification } from 'web-push';
import { env } from '../src/config/env.ts';
import { sequelize } from '../src/database/connection.ts';
import { Catalog, CatalogVersion, MotorcycleCategory, MotorcycleModel } from '../src/database/models.ts';
import { composeMessage, sendAnnouncement } from '../src/jobs/announce.ts';
import { handlers } from '../src/jobs/handlers.ts';
import { processNextJob } from '../src/jobs/queue.ts';
import { pruneSearchLogs } from '../src/modules/analytics/routes.ts';
import { select } from '../src/services/db.ts';
import { todayWib } from '../src/services/wib.ts';
import { client, loginAs, makeUser, resetUsers } from './helpers.ts';

// Semua nama di sini rekaan khusus tes.
const { publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY } = generateVAPIDKeys();
vi.mock('web-push', async (original) => ({ ...(await original<object>()), sendNotification: vi.fn() }));
const send = vi.mocked(sendNotification);

async function reset() {
  await Catalog.update({ currentVersionId: null }, { where: {} });
  for (const t of ['jobs', 'analytics_daily', 'search_logs', 'push_subscriptions', 'catalog_versions', 'catalogs', 'price_history', 'price_list_items', 'price_lists', 'motorcycle_models']) {
    await sequelize.query(`DELETE FROM ${t}`);
  }
  await resetUsers();
}

async function makeCatalog(slug: string, status: 'draft' | 'published' = 'published') {
  const category = await MotorcycleCategory.findOne({ where: { slug: 'matic' }, rejectOnEmpty: true });
  const [model] = await MotorcycleModel.findOrCreate({ where: { slug: 'contoh-pakai' }, defaults: { name: 'Contoh Pakai', slug: 'contoh-pakai', modelCode: null, engineCc: null, yearStart: null, yearEnd: null, isActive: true, categoryId: category.id } });
  const catalog = await Catalog.create({ modelId: model.id, title: `Buku ${slug}`, slug, periodStart: null, periodEnd: null, status, allowDownload: true, publishedAt: status === 'published' ? new Date() : null });
  const version = await CatalogVersion.create({ catalogId: catalog.id, versionLabel: 'v1', publicId: crypto.randomUUID(), originalName: 'uji.pdf', filePath: 'x', fileSize: 1, sha256: '0'.repeat(64), pageCount: 1, textStatus: 'native', processStatus: 'ready', uploadedBy: null });
  await catalog.update({ currentVersionId: version.id });
  return catalog;
}
const subscription = (id: string) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${id}`,
  keys: { p256dh: generateVAPIDKeys().publicKey, auth: randomBytes(16).toString('base64url') },
});
const jobs = () => select<{ type: string; status: string; wait: number }>("SELECT type, status, TIMESTAMPDIFF(MINUTE, NOW(), run_after) AS wait FROM jobs WHERE type = 'push.announce'");
const subscribers = async () => (await select('SELECT id FROM push_subscriptions')).length;

beforeEach(async () => {
  await reset();
  Object.assign(env, { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY });
  send.mockReset().mockResolvedValue({ statusCode: 201, body: '', headers: {} });
});
afterEach(() => Object.assign(env, { VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '' }));
afterAll(reset);

it('mencatat pemakaian pengunjung dan menampilkannya per hari WIB', async () => {
  const catalog = await makeCatalog('buku-a');
  const visitor = client();
  const post = (body: object) => visitor.post('/api/v1/events').send(body);
  await post({ type: 'visit' }).expect(204);
  await post({ type: 'visit' }).expect(204);
  await post({ type: 'catalog', slug: 'buku-a' }).expect(204);
  await post({ type: 'search', q: '  Kampas   REM ', found: true }).expect(204);
  await post({ type: 'search', q: 'kampas rem', found: true }).expect(204);
  await post({ type: 'search', q: 'tidak ada', found: false }).expect(204);

  await makeUser('viewer');
  const res = await (await loginAs('viewer@uji.test')).get('/api/v1/admin/analytics?days=7').expect(200);
  const data = (res.body as { data: Analytics }).data;
  expect(data.daily).toHaveLength(7);
  expect(data.daily.at(-1)).toEqual({ day: todayWib(), visits: 2, catalogs: 1, searches: 3 });
  expect(data.daily[0]).toMatchObject({ visits: 0, catalogs: 0, searches: 0 });
  expect(data.topCatalogs).toEqual([{ id: catalog.id, title: 'Buku buku-a', modelName: 'Contoh Pakai', total: 1 }]);
  expect(data.topSearches[0]).toEqual({ q: 'kampas rem', total: 2 });
  expect(data.missedSearches).toEqual([{ q: 'tidak ada', total: 1 }]);
  expect(data.subscribers).toBe(0);
});

it('tidak menghitung pengelola, robot, katalog draft, atau isian yang salah', async () => {
  await makeCatalog('draft-a', 'draft');
  await makeUser('viewer');
  await (await loginAs('viewer@uji.test')).post('/api/v1/events').send({ type: 'visit' }).expect(204);
  await client().post('/api/v1/events').set('User-Agent', 'Mozilla/5.0 (compatible; Googlebot/2.1)').send({ type: 'visit' }).expect(204);
  await client().post('/api/v1/events').send({ type: 'catalog', slug: 'draft-a' }).expect(404);
  await client().post('/api/v1/events').send({ type: 'lain' }).expect(422);
  await client().post('/api/v1/events').set('Origin', 'https://jahat.test').send({ type: 'visit' }).expect(403);
  expect(await select('SELECT * FROM analytics_daily')).toEqual([]);
});

it('statistik wajib login dan rentangnya dibatasi', async () => {
  await client().get('/api/v1/admin/analytics').expect(401);
  await makeUser('viewer');
  await (await loginAs('viewer@uji.test')).get('/api/v1/admin/analytics?days=5000').expect(422);
});

it('kata pencarian lama dihapus, yang baru tidak', async () => {
  await sequelize.query("INSERT INTO search_logs (query_norm, result_count, source, created_at) VALUES ('lama', 1, 'web', NOW() - INTERVAL 181 DAY), ('baru', 1, 'web', NOW())");
  await pruneSearchLogs();
  expect(await select('SELECT query_norm AS q FROM search_logs')).toEqual([{ q: 'baru' }]);
});

it('langganan hanya menerima alamat layanan push dan tidak menggandakan', async () => {
  const sub = subscription('satu');
  const post = (body: object) => client().post('/api/v1/push/subscriptions').send(body);
  await post(sub).expect(204);
  await post(sub).expect(204);
  expect(await subscribers()).toBe(1);
  for (const endpoint of ['https://127.0.0.1/x', 'https://fcm.googleapis.com.jahat.test/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'https://a@fcm.googleapis.com/x', 'https://jahatpush.apple.com/x']) {
    await post({ ...sub, endpoint }).expect(422);
  }
  await post({ ...subscription('apel'), endpoint: 'https://web.push.apple.com/abc' }).expect(204);
  await client().delete('/api/v1/push/subscriptions').send({ endpoint: sub.endpoint }).expect(204);
  expect(await subscribers()).toBe(1);

  Object.assign(env, { VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '' });
  await post(sub).expect(409);
  expect((await client().get('/api/v1/config')).body.data.pushKey).toBeNull();
});

it('beberapa publikasi menjadi satu notifikasi, dan yang dibatalkan tidak dikirim', async () => {
  const [a, b, c] = [await makeCatalog('a', 'draft'), await makeCatalog('b', 'draft'), await makeCatalog('c', 'draft')];
  await makeUser('super_admin');
  const admin = await loginAs('super_admin@uji.test');
  for (const { id } of [a, b, c]) await admin.post(`/api/v1/admin/catalogs/${id}/publish`).expect((r) => expect(r.status).toBeLessThan(300));
  const queued = await jobs();
  expect(queued).toHaveLength(1);
  expect(queued[0]!.wait).toBeGreaterThanOrEqual(9);
  expect(await processNextJob(handlers)).toBe(false);

  await admin.post(`/api/v1/admin/catalogs/${c.id}/unpublish`).expect((r) => expect(r.status).toBeLessThan(300));
  await client().post('/api/v1/push/subscriptions').send(subscription('hp')).expect(204);
  await sequelize.query('UPDATE jobs SET run_after = NOW(3)');
  expect(await processNextJob(handlers)).toBe(true);
  expect(send).toHaveBeenCalledTimes(1);
  expect(JSON.parse(send.mock.calls[0]![1] as string)).toEqual({ title: '2 katalog diperbarui', body: 'Buku b, Buku a', url: '/', icon: '/icon-192.png' });
});

it('tidak mengantrekan apa pun bila notifikasi belum dikonfigurasi', async () => {
  Object.assign(env, { VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '' });
  const { id } = await makeCatalog('a', 'draft');
  await makeUser('super_admin');
  await (await loginAs('super_admin@uji.test')).post(`/api/v1/admin/catalogs/${id}/publish`);
  expect(await jobs()).toEqual([]);
});

it('isi notifikasi sesuai yang terbit, tanpa angka harga', async () => {
  const since = new Date(Date.now() - 1000);
  expect(await composeMessage(since)).toBeNull();
  await sequelize.query("INSERT INTO price_lists (name, period, effective_from, scope, status, published_at) VALUES ('Harga Uji', '2099-01', '2099-01-01', 'full', 'published', NOW(3))");
  expect(await composeMessage(since)).toEqual({ title: 'Daftar harga diperbarui', body: 'Harga Uji, mulai berlaku 1 Januari 2099', url: '/harga' });
  await makeCatalog('satu');
  expect(await composeMessage(since)).toMatchObject({ title: 'Katalog dan harga diperbarui', url: '/' });
  await sequelize.query('DELETE FROM price_lists');
  expect(await composeMessage(since)).toEqual({ title: 'Katalog diperbarui', body: 'Buku satu (Contoh Pakai)', url: '/baca/satu' });
});

it('perangkat yang mencabut izin dihapus; gangguan sementara tidak menghapus atau mengulang', async () => {
  const since = new Date(Date.now() - 1000).toISOString();
  await makeCatalog('satu');
  for (const id of ['hilang', 'sibuk', 'baik']) await client().post('/api/v1/push/subscriptions').send(subscription(id)).expect(204);
  send.mockImplementation(async ({ endpoint }) => {
    if (endpoint.endsWith('hilang')) throw new WebPushError('gone', 410, {}, '', endpoint);
    if (endpoint.endsWith('sibuk')) throw new WebPushError('busy', 503, {}, '', endpoint);
    return { statusCode: 201, body: '', headers: {} };
  });
  await sendAnnouncement({ since });
  expect(send).toHaveBeenCalledTimes(3);
  expect(await subscribers()).toBe(2);
});

it('pesan benar-benar terenkripsi dan ditandatangani dengan kunci yang disimpan', () => {
  const sub = subscription('x');
  const request = generateRequestDetails(sub, 'rahasia', { vapidDetails: { subject: 'https://localhost', publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY } });
  expect(request.body?.toString('latin1')).not.toContain('rahasia');
  expect(request.headers.Authorization).toContain(VAPID_PUBLIC_KEY);
});
