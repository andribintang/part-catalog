import type { RoleCode } from '@pkh/shared';
import request from 'supertest';
import { createApp } from '../src/app.ts';
import { env } from '../src/config/env.ts';
import { ActivityLog, Role, Session, User } from '../src/database/models.ts';
import { hashPassword } from '../src/services/passwords.ts';

export const PASSWORD = 'sandi-uji-12345';
const passwordHash = hashPassword(PASSWORD);

export async function resetUsers() {
  await Session.destroy({ where: {} });
  await ActivityLog.destroy({ where: {} });
  await User.destroy({ where: {} });
}

export async function makeUser(roleCode: RoleCode, overrides: { email?: string; mustChangePassword?: boolean } = {}) {
  const role = await Role.findOne({ where: { code: roleCode }, rejectOnEmpty: true });
  return User.create({
    name: `Uji ${roleCode}`,
    email: `${roleCode}@uji.test`,
    roleId: role.id,
    passwordHash: await passwordHash,
    ...overrides,
  });
}

/** Klien dengan cookie sendiri dan header Origin seperti browser. */
export const client = (app = createApp()) => request.agent(app).set('Origin', env.APP_ORIGIN);

export async function loginAs(email: string, password = PASSWORD) {
  const agent = client();
  const res = await agent.post('/api/v1/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`Login gagal: ${res.status}`);
  return agent;
}
