import request from 'supertest';
import { Types } from 'mongoose';
import app from '../app';
import { AuditLog, Invite, User } from '../models';
import { AuditAction, UserRole, UserStatus } from '../types/enums';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'Password123';

const signIn = async (email: string, userAgent = 'Laptop') => {
  const res = await request(app)
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .set('User-Agent', userAgent)
    .send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  return {
    token: res.body.data.accessToken as string,
    cookie: (res.get('Set-Cookie') ?? [])[0],
  };
};

const call = (token: string, method: 'get' | 'post' | 'patch' | 'delete', path: string) =>
  request(app)[method](`/api${path}`).set('Authorization', `Bearer ${token}`);

const organizationId = new Types.ObjectId();
let owner: string;
let member: string;

beforeEach(async () => {
  for (const role of [UserRole.OWNER, UserRole.MEMBER]) {
    await User.create({
      organizationId,
      name: `${role} person`,
      email: `${role.toLowerCase()}@example.com`,
      password: PASSWORD,
      role,
      status: UserStatus.ACTIVE,
      invitedAt: new Date(),
    });
  }
  owner = (await signIn('owner@example.com')).token;
  member = (await signIn('member@example.com')).token;
});

describe('invites', () => {
  const invite = (email = 'new@example.com') =>
    call(owner, 'post', '/auth/invite').send({ email, role: UserRole.MEMBER });
  const tokenIn = (res: request.Response): string =>
    new URL(res.body.data.inviteLink).searchParams.get('token')!;
  const register = (token: string) =>
    request(app)
      .post('/api/auth/register-via-invite')
      .set('Origin', ORIGIN)
      .send({ token, name: 'New Person', password: PASSWORD });
  const validate = (token: string) => request(app).get(`/api/auth/validate-invite/${token}`);

  it('stores only a hash and never lists it', async () => {
    const res = await invite();
    expect(res.status).toBe(201);
    const stored = await Invite.findOne().select('+token');
    expect(stored!.token).toMatch(/^[0-9a-f]{64}$/);
    expect(stored!.token).not.toBe(tokenIn(res));

    const list = await call(owner, 'get', '/users/invites');
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].token).toBeUndefined();
    // The stored value must not work as a token
    expect((await validate(stored!.token)).status).toBe(404);
  });

  it('works once', async () => {
    const token = tokenIn(await invite());
    expect((await validate(token)).body.data.email).toBe('new@example.com');
    expect((await register(token)).status).toBe(201);
    expect((await register(token)).status).toBe(404);
  });

  it('replaces the old link when renewed, also after it expired', async () => {
    const created = await invite();
    const { id } = created.body.data.invite;
    await Invite.updateOne({ _id: id }, { expiresAt: new Date(0) });
    expect((await register(tokenIn(created))).status).toBe(400);

    const renewed = await call(owner, 'post', `/auth/invites/${id}/renew`);
    expect(renewed.status).toBe(200);
    expect((await register(tokenIn(created))).status).toBe(404);
    expect((await register(tokenIn(renewed))).status).toBe(201);
    expect((await call(owner, 'post', `/auth/invites/${id}/renew`)).status).toBe(404);
  });

  it('stops working when cancelled, and the address can be invited again', async () => {
    const created = await invite();
    const { id } = created.body.data.invite;
    expect((await invite()).status).toBe(409);
    expect((await call(owner, 'delete', `/auth/invites/${id}`)).status).toBe(200);
    expect((await register(tokenIn(created))).status).toBe(404);
    expect((await call(owner, 'post', `/auth/invites/${id}/renew`)).status).toBe(404);
    expect((await invite()).status).toBe(201);

    const cancelled = await call(owner, 'get', '/users/invites?status=cancelled');
    expect(cancelled.body.data).toHaveLength(1);
    const pending = await call(owner, 'get', '/users/invites?status=pending');
    expect(pending.body.data).toHaveLength(1);
  });

  it('does not renew an expired invite when a newer one is active', async () => {
    const { id } = (await invite()).body.data.invite;
    await Invite.updateOne({ _id: id }, { expiresAt: new Date(0) });
    expect((await invite()).status).toBe(201);
    expect((await call(owner, 'post', `/auth/invites/${id}/renew`)).status).toBe(409);
  });

  it('can be managed only by owners', async () => {
    const { id } = (await invite()).body.data.invite;
    expect((await call(member, 'post', `/auth/invites/${id}/renew`)).status).toBe(403);
    expect((await call(member, 'delete', `/auth/invites/${id}`)).status).toBe(403);
  });
});

describe('sessions', () => {
  const list = async (token: string) => (await call(token, 'get', '/auth/sessions')).body.data;
  const refresh = (cookie: string) =>
    request(app).post('/api/auth/refresh-token').set('Origin', ORIGIN).set('Cookie', cookie);

  it('lists own sessions only and marks the current one', async () => {
    await signIn('member@example.com', 'Phone');
    const sessions = await list(member);
    expect(sessions).toHaveLength(2);
    expect(sessions.filter((s: any) => s.isCurrent)).toHaveLength(1);
    expect(sessions.find((s: any) => !s.isCurrent).userAgent).toBe('Phone');
    expect(JSON.stringify(sessions)).not.toMatch(/hash/i);
  });

  it('ends another session at once, including its access token', async () => {
    const phone = await signIn('member@example.com', 'Phone');
    const { id } = (await list(member)).find((s: any) => !s.isCurrent);
    expect((await call(member, 'delete', `/auth/sessions/${id}`)).status).toBe(200);
    expect((await call(phone.token, 'get', '/auth/me')).status).toBe(401);
    expect((await refresh(phone.cookie)).status).toBe(401);
    expect((await call(member, 'get', '/auth/me')).status).toBe(200);
  });

  it("cannot end the current session or someone else's", async () => {
    const own = (await list(member))[0].id;
    const other = (await list(owner))[0].id;
    expect((await call(member, 'delete', `/auth/sessions/${own}`)).status).toBe(400);
    expect((await call(member, 'delete', `/auth/sessions/${other}`)).status).toBe(404);
    expect((await call(owner, 'get', '/auth/me')).status).toBe(200);
  });

  it('ends all other sessions together', async () => {
    await signIn('member@example.com');
    await signIn('member@example.com');
    const res = await call(member, 'delete', '/auth/sessions');
    expect(res.body.data.ended).toBe(2);
    expect(await list(member)).toHaveLength(1);
    expect((await call(owner, 'get', '/auth/me')).status).toBe(200);
  });

  it('signing out leaves other devices signed in', async () => {
    const phone = await signIn('member@example.com', 'Phone');
    const res = await call(phone.token, 'post', '/auth/logout').set('Origin', ORIGIN);
    expect(res.status).toBe(200);
    expect((await call(phone.token, 'get', '/auth/me')).status).toBe(401);
    expect((await call(member, 'get', '/auth/me')).status).toBe(200);
  });

  it('deactivating a user ends their sessions for good', async () => {
    const user = await User.findOne({ email: 'member@example.com' });
    const path = `/users/${user!._id}/status`;
    await call(owner, 'patch', path).send({ status: UserStatus.INACTIVE });
    await call(owner, 'patch', path).send({ status: UserStatus.ACTIVE });
    expect((await call(member, 'get', '/auth/me')).status).toBe(401);
  });
});

describe('audit log', () => {
  const logs = async (query = '') => (await call(owner, 'get', `/audit-logs${query}`)).body;

  it('is for owners only', async () => {
    expect((await call(member, 'get', '/audit-logs')).status).toBe(403);
  });

  it('filters by action and person', async () => {
    await call(owner, 'post', '/access/apps').send({ name: 'GitHub' });
    expect((await logs()).pagination.total).toBe(3);

    const created = await logs('?action=APP_ADDED');
    expect(created.data).toHaveLength(1);
    expect(created.data[0].userId.email).toBe('owner@example.com');

    expect((await logs('?user=MEMBER%40example')).data.map((l: any) => l.action)).toEqual([
      AuditAction.USER_LOGIN,
    ]);
    expect((await logs('?user=.*')).data).toHaveLength(0);
  });

  it('filters by time, with an exclusive end', async () => {
    await AuditLog.deleteMany({ organizationId });
    // The collection insert keeps these dates instead of using the current time
    await AuditLog.collection.insertMany(
      ['2026-01-01', '2026-01-02', '2026-01-03'].map((day) => ({
        organizationId,
        action: AuditAction.USER_LOGIN,
        createdAt: new Date(day),
      }))
    );
    const { data } = await logs('?from=2026-01-02&to=2026-01-03');
    expect(data.map((l: any) => l.createdAt)).toEqual(['2026-01-02T00:00:00.000Z']);
  });

  it('pages without repeating entries that share a time', async () => {
    await AuditLog.deleteMany({ organizationId });
    const createdAt = new Date();
    await AuditLog.collection.insertMany(
      Array.from({ length: 25 }, () => ({
        organizationId,
        action: AuditAction.USER_LOGIN,
        createdAt,
      }))
    );
    const pages = await Promise.all([1, 2, 3].map((page) => logs(`?limit=10&page=${page}`)));
    const ids = pages.flatMap((page) => page.data.map((l: any) => l._id));
    expect(ids).toHaveLength(25);
    expect(new Set(ids).size).toBe(25);
  });

  it.each(['action=NOPE', 'from=yesterday', 'limit=1000', 'user[$ne]=x'])(
    'rejects ?%s',
    async (query) => {
      expect((await call(owner, 'get', `/audit-logs?${query}`)).status).toBe(400);
    }
  );
});
