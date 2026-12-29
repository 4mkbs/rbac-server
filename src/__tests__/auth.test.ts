import request from 'supertest';
import { Types } from 'mongoose';
import app from '../app';
import { User } from '../models';
import { UserRole, UserStatus } from '../types/enums';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'Password123';

const organizationId = new Types.ObjectId();

const createUser = (role: UserRole = UserRole.MEMBER) =>
  User.create({
    organizationId,
    name: 'Test User',
    email: `${role.toLowerCase()}@example.com`,
    password: PASSWORD,
    role,
    status: UserStatus.ACTIVE,
    invitedAt: new Date(),
  });

const cookieOf = (res: request.Response): string =>
  (res.get('Set-Cookie') ?? []).find((c) => c.startsWith('refreshToken=')) ?? '';

const login = async (role: UserRole = UserRole.MEMBER) => {
  const res = await request(app)
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .send({ email: `${role.toLowerCase()}@example.com`, password: PASSWORD });
  expect(res.status).toBe(200);
  return { res, cookie: cookieOf(res), accessToken: res.body.data.accessToken as string };
};

const refresh = (cookie: string, origin: string | null = ORIGIN) => {
  const req = request(app).post('/api/auth/refresh-token').set('Cookie', cookie);
  return origin ? req.set('Origin', origin) : req;
};

const getMe = (accessToken: string) =>
  request(app).get('/api/auth/me').set('Authorization', `Bearer ${accessToken}`);

describe('refresh token cookie', () => {
  beforeEach(() => createUser());

  it('is httpOnly and never appears in the response body', async () => {
    const { res, cookie } = await login();
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(res.body.data.refreshToken).toBeUndefined();
  });

  it('is replaced on refresh, and the new token works', async () => {
    const { cookie } = await login();
    const first = await refresh(cookie);
    expect(first.status).toBe(200);
    expect(first.body.data.user.email).toBe('member@example.com');
    expect(cookieOf(first)).not.toBe(cookie);
    expect((await refresh(cookieOf(first))).status).toBe(200);
    expect((await getMe(first.body.data.accessToken)).status).toBe(200);
  });

  it('ends the session when an old token is reused', async () => {
    const { cookie } = await login();
    const newest = cookieOf(await refresh(cookie));
    expect((await refresh(cookie)).status).toBe(401);
    expect((await refresh(newest)).status).toBe(401);
  });

  it('lets only one of several concurrent refreshes succeed', async () => {
    const { cookie } = await login();
    const results = await Promise.all([1, 2, 3, 4].map(() => refresh(cookie)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
  });

  it('does not affect other sessions when one is revoked', async () => {
    const a = await login();
    const b = await login();
    await refresh(a.cookie);
    await refresh(a.cookie);
    expect((await refresh(b.cookie)).status).toBe(200);
  });
});

describe('logout', () => {
  it('invalidates both the refresh and the access token', async () => {
    await createUser();
    const { cookie, accessToken } = await login();
    const res = await request(app)
      .post('/api/auth/logout')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(res.status).toBe(200);
    expect((await refresh(cookie)).status).toBe(401);
    expect((await getMe(accessToken)).status).toBe(401);
  });
});

describe('CSRF and CORS', () => {
  beforeEach(() => createUser());

  it.each([['https://evil.example'], [null]])('rejects a refresh from origin %s', async (origin) => {
    const { cookie } = await login();
    expect((await refresh(cookie, origin)).status).toBe(403);
    // The rejected request must not have consumed the token
    expect((await refresh(cookie)).status).toBe(200);
  });

  it('rejects a cross-site login form', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://evil.example')
      .type('form')
      .send({ email: 'member@example.com', password: PASSWORD });
    expect(res.status).toBe(403);
  });

  it('sends CORS headers only to allowed origins', async () => {
    const ok = await request(app).get('/api/health').set('Origin', ORIGIN);
    const bad = await request(app).get('/api/health').set('Origin', 'https://evil.example');
    expect(ok.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect(bad.get('Access-Control-Allow-Origin')).toBeUndefined();
  });
});

describe('role access', () => {
  const listUsers = (token: string) =>
    request(app).get('/api/users').set('Authorization', `Bearer ${token}`);

  it.each([
    [UserRole.MEMBER, 403],
    [UserRole.MANAGER, 403],
    [UserRole.OWNER, 200],
  ])('%s listing users gets %i', async (role, status) => {
    await createUser(role);
    const { accessToken } = await login(role);
    expect((await listUsers(accessToken)).status).toBe(status);
  });

  it('applies a demotion to access tokens already issued', async () => {
    const admin = await createUser(UserRole.OWNER);
    const { accessToken } = await login(UserRole.OWNER);
    await User.updateOne({ _id: admin._id }, { role: UserRole.MEMBER });
    expect((await listUsers(accessToken)).status).toBe(403);
  });
});

it('no longer exposes the seed endpoint', async () => {
  const res = await request(app).post('/api/seed').send({ secretKey: 'initial-setup-key-2026' });
  expect(res.status).toBe(404);
});
