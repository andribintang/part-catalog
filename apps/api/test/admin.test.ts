import { ROLES, ROLE_CODES } from '@pkh/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { User } from '../src/database/models.ts';
import { client, loginAs, makeUser, resetUsers } from './helpers.ts';

const API = '/api/v1/admin';
beforeEach(resetUsers);

describe('hak akses', () => {
  it('menolak pengunjung tanpa login di semua endpoint admin', async () => {
    for (const path of ['/overview', '/users', '/activity-logs', '/tidak-ada']) {
      expect((await client().get(API + path)).status).toBe(401);
    }
  });

  it.each(ROLE_CODES)('mengikuti permission role %s', async (role) => {
    await makeUser(role);
    const agent = await loginAs(`${role}@uji.test`);
    const allowed = ROLES[role].permissions;
    const expected = (p: (typeof allowed)[number]) => (allowed.includes(p) ? 200 : 403);
    expect((await agent.get(`${API}/overview`)).status).toBe(expected('dashboard.view'));
    expect((await agent.get(`${API}/users`)).status).toBe(expected('users.manage'));
    expect((await agent.get(`${API}/activity-logs`)).status).toBe(expected('logs.view'));
    const create = await agent.post(`${API}/users`).send({ name: 'Baru', email: 'baru@uji.test', roleCode: 'super_admin' });
    expect(create.status).toBe(role === 'super_admin' ? 201 : 403);
  });
});

describe('manajemen pengguna', () => {
  it('membuat pengguna dengan sandi sementara yang bisa dipakai masuk', async () => {
    await makeUser('super_admin');
    const agent = await loginAs('super_admin@uji.test');
    const input = { name: 'Ani', email: 'ani@uji.test', roleCode: 'editor' };
    const res = await agent.post(`${API}/users`).send(input);
    expect(res.status).toBe(201);
    expect(res.body.data.user.mustChangePassword).toBe(true);
    await loginAs('ani@uji.test', res.body.data.temporaryPassword);

    const duplicate = await agent.post(`${API}/users`).send({ ...input, email: 'ANI@uji.test' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.fields.email).toBeTruthy();

    const log = await agent.get(`${API}/activity-logs`);
    expect(log.body.data.map((r: { action: string }) => r.action)).toContain('user.created');
    expect(JSON.stringify(log.body)).not.toContain(res.body.data.temporaryPassword);
  });

  it('memutus akses seketika saat dinonaktifkan atau sandi direset', async () => {
    await makeUser('super_admin');
    const editor = await makeUser('editor');
    const admin = await loginAs('super_admin@uji.test');
    let victim = await loginAs(editor.email);
    const reset = await admin.post(`${API}/users/${editor.id}/reset-password`);
    expect((await victim.get(`${API}/overview`)).status).toBe(401);
    victim = await loginAs(editor.email, reset.body.data.temporaryPassword);
    await admin.patch(`${API}/users/${editor.id}`).send({ isActive: false });
    expect((await victim.get('/api/v1/auth/me')).status).toBe(401);
  });

  it('menerapkan perubahan role tanpa perlu masuk ulang', async () => {
    await makeUser('super_admin');
    const user = await makeUser('viewer');
    const admin = await loginAs('super_admin@uji.test');
    const agent = await loginAs(user.email);
    await admin.patch(`${API}/users/${user.id}`).send({ roleCode: 'super_admin' });
    expect((await agent.get(`${API}/users`)).status).toBe(200);
  });

  it('selalu menyisakan satu Super Admin aktif walau permintaan bersamaan', async () => {
    const a = await makeUser('super_admin', { email: 'a@uji.test' });
    const b = await makeUser('super_admin', { email: 'b@uji.test' });
    const [agentA, agentB] = [await loginAs(a.email), await loginAs(b.email)];
    expect((await agentA.patch(`${API}/users/${a.id}`).send({ isActive: false })).body.error.code).toBe('SELF_LOCKOUT');
    const results = await Promise.all([
      agentA.patch(`${API}/users/${b.id}`).send({ isActive: false }),
      agentB.patch(`${API}/users/${a.id}`).send({ roleCode: 'viewer' }),
    ]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    const active = await User.findAll({ where: { isActive: true }, include: 'role' });
    expect(active.filter((u) => u.role!.code === 'super_admin')).toHaveLength(1);
  });

  it('mencari dan membagi halaman, dengan % diperlakukan sebagai teks biasa', async () => {
    await makeUser('super_admin');
    await makeUser('viewer');
    const agent = await loginAs('super_admin@uji.test');
    const page = await agent.get(`${API}/users?limit=1&page=2`);
    expect(page.body.meta).toEqual({ page: 2, limit: 1, total: 2, totalPages: 2 });
    expect((await agent.get(`${API}/users?q=viewer`)).body.meta.total).toBe(1);
    expect((await agent.get(`${API}/users`).query({ q: '%' })).body.meta.total).toBe(0);
    expect((await agent.get(`${API}/users?limit=1000`)).status).toBe(422);
  });
});
