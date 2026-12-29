import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { env } from '../src/config/env.ts';
import { ActivityLog, Session, User } from '../src/database/models.ts';
import { PASSWORD, client, loginAs, makeUser, resetUsers } from './helpers.ts';

beforeEach(resetUsers);

describe('login', () => {
  it('memberi cookie httpOnly dan tidak menyimpan token asli', async () => {
    await makeUser('super_admin');
    const res = await client().post('/api/v1/auth/login').send({ email: ' SUPER_ADMIN@uji.test ', password: PASSWORD });
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain('argon2');
    const cookie = res.get('Set-Cookie')![0]!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    const token = /pkh_sid=([^;]+)/.exec(cookie)![1];
    expect((await Session.findAll())[0]!.id).not.toBe(token);
  });

  it('memberi jawaban sama untuk sandi salah, akun tidak ada, dan akun nonaktif', async () => {
    const user = await makeUser('viewer');
    const wrong = await client().post('/api/v1/auth/login').send({ email: user.email, password: 'salah' });
    const missing = await client().post('/api/v1/auth/login').send({ email: 'tidak@ada.test', password: 'salah' });
    await user.update({ isActive: false });
    const inactive = await client().post('/api/v1/auth/login').send({ email: user.email, password: PASSWORD });
    for (const res of [wrong, missing, inactive]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual(wrong.body);
    }
  });

  it('membatasi percobaan berulang', async () => {
    const agent = client();
    const attempt = () => agent.post('/api/v1/auth/login').send({ email: 'x@uji.test', password: 'salah' });
    for (let i = 0; i < 10; i++) expect((await attempt()).status).toBe(401);
    expect((await attempt()).status).toBe(429);
  });

  it.each([{ email: { $gt: '' }, password: 'x' }, { email: "' OR 1=1 --", password: 'x' }, {}])(
    'menolak input tidak valid %j',
    async (body) => {
      expect((await client().post('/api/v1/auth/login').send(body)).status).toBe(422);
    },
  );
});

describe('proteksi permintaan', () => {
  it('menolak permintaan dari situs lain atau tanpa Origin', async () => {
    await makeUser('viewer');
    const body = { email: 'viewer@uji.test', password: PASSWORD };
    const foreign = await request(createApp()).post('/api/v1/auth/login').set('Origin', 'https://jahat.test').send(body);
    const none = await request(createApp()).post('/api/v1/auth/login').send(body);
    expect([foreign.status, none.status]).toEqual([403, 403]);
  });

  it('mengembalikan 400 untuk JSON rusak tanpa membocorkan detail', async () => {
    const res = await request(createApp())
      .post('/api/v1/auth/login')
      .set('Origin', env.APP_ORIGIN)
      .set('Content-Type', 'application/json')
      .send('{rusak');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });
});

describe('session', () => {
  it('berakhir setelah logout', async () => {
    await makeUser('viewer');
    const agent = await loginAs('viewer@uji.test');
    expect((await agent.get('/api/v1/auth/me')).status).toBe(200);
    expect((await agent.post('/api/v1/auth/logout')).status).toBe(204);
    expect((await agent.get('/api/v1/auth/me')).status).toBe(401);
    expect(await Session.count()).toBe(0);
  });

  it.each([
    ['lewat batas mutlak', { expiresAt: new Date(Date.now() - 1000) }],
    ['terlalu lama diam', { lastSeenAt: new Date(Date.now() - 13 * 3_600_000) }],
  ])('ditolak bila %s', async (_label, change) => {
    await makeUser('viewer');
    const agent = await loginAs('viewer@uji.test');
    await Session.update(change, { where: {} });
    expect((await agent.get('/api/v1/auth/me')).status).toBe(401);
  });
});

describe('ganti kata sandi', () => {
  const next = 'sandi-baru-67890';

  it('mencabut session di perangkat lain dan mencatat aktivitas tanpa sandi', async () => {
    await makeUser('viewer');
    const here = await loginAs('viewer@uji.test');
    const elsewhere = await loginAs('viewer@uji.test');
    const res = await here.post('/api/v1/auth/change-password').send({ currentPassword: PASSWORD, newPassword: next });
    expect(res.status).toBe(200);
    expect((await here.get('/api/v1/auth/me')).status).toBe(200);
    expect((await elsewhere.get('/api/v1/auth/me')).status).toBe(401);
    await loginAs('viewer@uji.test', next);
    expect(JSON.stringify(await ActivityLog.findAll())).not.toContain(next);
  });

  it('wajib dilakukan sebelum membuka dashboard dengan sandi sementara', async () => {
    await makeUser('super_admin', { mustChangePassword: true });
    const agent = await loginAs('super_admin@uji.test');
    const blocked = await agent.get('/api/v1/admin/overview');
    expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
    await agent.post('/api/v1/auth/change-password').send({ currentPassword: PASSWORD, newPassword: next });
    expect((await agent.get('/api/v1/admin/overview')).status).toBe(200);
  });

  it('menolak sandi lama yang salah', async () => {
    await makeUser('viewer');
    const agent = await loginAs('viewer@uji.test');
    const res = await agent.post('/api/v1/auth/change-password').send({ currentPassword: 'salah', newPassword: next });
    expect(res.status).toBe(422);
    expect(res.body.error.fields.currentPassword).toBeTruthy();
    expect((await User.findOne())!.mustChangePassword).toBe(false);
  });
});
