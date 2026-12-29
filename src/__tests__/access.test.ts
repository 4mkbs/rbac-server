import request from 'supertest';
import app from '../app';
import { AuditLog, Grant, ManagedApp, Person, User } from '../models';
import { AccessService } from '../services';
import { AuditAction, UserRole } from '../types/enums';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'Password123';

const register = (email: string, organizationName = 'Company') =>
  request(app)
    .post('/api/auth/register')
    .set('Origin', ORIGIN)
    .send({ organizationName, name: 'The Owner', email, password: PASSWORD });

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
const client = (token: string) => (method: Method, path: string, body?: object) =>
  request(app)[method](`/api${path}`).set('Authorization', `Bearer ${token}`).send(body);
type Client = ReturnType<typeof client>;

const newCompany = async (email: string) => {
  const res = await register(email);
  expect(res.status).toBe(201);
  return { call: client(res.body.data.accessToken), organizationId: res.body.data.user.organization.id as string };
};

/** Sign in as someone else in the same organization. */
const signInAs = async (organizationId: string, role: UserRole, email: string): Promise<Client> => {
  await User.create({ organizationId, name: 'Someone', email, password: PASSWORD, role, invitedAt: new Date() });
  const res = await request(app).post('/api/auth/login').send({ email, password: PASSWORD });
  return client(res.body.data.accessToken);
};

const add = async (call: Client, path: 'people' | 'apps', body: object): Promise<string> => {
  const res = await call('post', `/access/${path}`, body);
  expect(res.status).toBe(201);
  return res.body.data.id;
};
const map = async (call: Client) => (await call('get', '/access')).body.data;
const actions = async (organizationId: string) =>
  (await AuditLog.find({ organizationId }).sort({ createdAt: 1, _id: 1 })).map((log) => log.action);

let call: Client;
let organizationId: string;

beforeEach(async () => {
  ({ call, organizationId } = await newCompany('owner@example.com'));
});

describe('registration', () => {
  it('creates an empty organization with its owner', async () => {
    const me = (await call('get', '/auth/me')).body.data.user;
    expect(me).toMatchObject({ role: UserRole.OWNER, organization: { id: organizationId, name: 'Company' } });
    expect(await map(call)).toEqual({ people: [], apps: [], grants: [] });
  });

  it('refuses an address that has an account, without leaving an organization behind', async () => {
    expect((await register('OWNER@example.com')).status).toBe(409);
    const results = await Promise.all([1, 2, 3].map(() => register('new@example.com')));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(await User.countDocuments({ email: 'new@example.com' })).toBe(1);
    expect(await User.db.collection('organizations').countDocuments()).toBe(2);
  });

  it.each([
    { organizationName: '' },
    { name: { $ne: 1 } },
    { password: 'short' },
    { password: `Aa1${'x'.repeat(80)}` },
  ])('rejects %j', async (change) => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ organizationName: 'X Ltd', name: 'Name', email: 'x@example.com', password: PASSWORD, ...change });
    expect(res.status).toBe(400);
  });
});

describe('access', () => {
  let personId: string;
  let appId: string;
  beforeEach(async () => {
    personId = await add(call, 'people', { name: 'Imran', email: 'Imran@Example.com' });
    appId = await add(call, 'apps', { name: 'GitHub' });
  });
  const give = (level: string, endsOn: string | null = null) =>
    call('put', '/access/grants', { personId, appId, level, endsOn });

  it('is given, changed and removed, and every step is in the history', async () => {
    expect((await give('READ')).status).toBe(200);
    expect((await give('ADMIN', '2026-12-31')).status).toBe(200);
    // Saving the same thing again is not an event
    expect((await give('ADMIN', '2026-12-31')).status).toBe(200);

    const { grants } = await map(call);
    expect(grants).toHaveLength(1);
    expect(grants[0]).toMatchObject({ personId, appId, level: 'ADMIN', endsOn: '2026-12-31' });

    expect((await call('delete', `/access/grants/${grants[0].id}`)).status).toBe(200);
    expect((await call('delete', `/access/grants/${grants[0].id}`)).status).toBe(404);
    expect((await map(call)).grants).toEqual([]);

    const logs = await AuditLog.find({ organizationId, targetType: 'Grant' }).sort({ createdAt: 1, _id: 1 });
    expect(logs.map((l) => l.action)).toEqual([
      AuditAction.ACCESS_GIVEN,
      AuditAction.ACCESS_CHANGED,
      AuditAction.ACCESS_REMOVED,
    ]);
    expect(logs[1].details).toMatchObject({ person: 'Imran', app: 'GitHub', level: 'ADMIN', from: { level: 'READ' } });
    expect(logs[2].details).toMatchObject({ proof: 'BY_HAND' });
  });

  it('is not saved when its history entry cannot be saved', async () => {
    const spy = jest.spyOn(AuditLog, 'insertMany').mockRejectedValue(new Error('no history') as never);
    expect((await give('READ')).status).toBe(500);
    spy.mockRestore();
    expect((await map(call)).grants).toEqual([]);
  });

  it('stays one entry when several people save at once', async () => {
    const results = await Promise.all(['READ', 'WRITE', 'ADMIN', 'READ'].map((level) => give(level)));
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect((await map(call)).grants).toHaveLength(1);
  });

  it('blocks deleting a person or app that still has access', async () => {
    await give('READ');
    expect((await call('delete', `/access/people/${personId}`)).status).toBe(409);
    expect((await call('delete', `/access/apps/${appId}`)).status).toBe(409);
    const { people, apps, grants } = await map(call);
    expect([people.length, apps.length, grants.length]).toEqual([1, 1, 1]);
  });

  it('never leaves access without a person when both change at once', async () => {
    for (let i = 0; i < 10; i++) {
      personId = await add(call, 'people', { name: `Person ${i}` });
      await Promise.all([give('READ'), call('delete', `/access/people/${personId}`)]);
      const { people, grants } = await map(call);
      const has = (list: any[], key: string) => list.some((x) => x[key] === personId);
      expect(has(people, 'id')).toBe(has(grants, 'personId'));
    }
  });

  it('records what changed about a person', async () => {
    const body = { name: 'Imran', email: 'imran@example.com', jobTitle: '', lastDay: '2026-12-31' };
    expect((await call('put', `/access/people/${personId}`, body)).status).toBe(200);
    expect((await call('put', `/access/people/${personId}`, body)).status).toBe(200);
    const logs = await AuditLog.find({ organizationId, action: AuditAction.PERSON_UPDATED });
    expect(logs).toHaveLength(1);
    expect(logs[0].details!.changes).toEqual({ lastDay: { from: null, to: '2026-12-31' } });
  });

  it('treats app names and emails as the same in any case', async () => {
    expect((await call('post', '/access/apps', { name: 'github' })).status).toBe(409);
    const same = await call('post', '/access/people', { name: 'Other', email: 'IMRAN@example.com' });
    expect(same.status).toBe(409);
    expect(same.body.message).toBe('This email already exists');
    // Many people can have no email
    await add(call, 'people', { name: 'A' });
    await add(call, 'people', { name: 'B', email: null });
  });

  it.each([
    [{ level: 'OWNER' }],
    [{ endsOn: '2026-02-30' }],
    [{ endsOn: 'tomorrow' }],
    [{ endsOn: { $gt: '' } }],
    [{ personId: { $ne: null } }],
  ])('rejects %j', async (change) => {
    const res = await call('put', '/access/grants', { personId, appId, level: 'READ', ...change });
    expect(res.status).toBe(400);
  });
});

describe('roles', () => {
  it('lets a manager change the map, but not see the history or sign-ins', async () => {
    const manager = await signInAs(organizationId, UserRole.MANAGER, 'manager@example.com');
    await add(manager, 'apps', { name: 'AWS' });
    expect((await manager('get', '/audit-logs')).status).toBe(403);
    expect((await manager('get', '/users')).status).toBe(403);
  });

  it('shows a member only their own access and lets them change nothing', async () => {
    const appId = await add(call, 'apps', { name: 'AWS' });
    for (const [name, email] of [['Me', 'me@example.com'], ['Other', 'other@example.com']]) {
      const personId = await add(call, 'people', { name, email });
      await call('put', '/access/grants', { personId, appId, level: 'READ' });
    }
    const member = await signInAs(organizationId, UserRole.MEMBER, 'me@example.com');
    const own = await map(member);
    expect(own.people.map((p: any) => p.name)).toEqual(['Me']);
    expect(own.grants).toHaveLength(1);

    const { id } = own.grants[0];
    const attempts: [Method, string, object?][] = [
      ['post', '/access/people', { name: 'X' }],
      ['put', `/access/people/${own.people[0].id}`, { name: 'X' }],
      ['delete', `/access/people/${own.people[0].id}`],
      ['post', '/access/apps', { name: 'X' }],
      ['put', `/access/apps/${appId}`, { name: 'X' }],
      ['delete', `/access/apps/${appId}`],
      ['put', '/access/grants', { personId: own.people[0].id, appId, level: 'ADMIN' }],
      ['delete', `/access/grants/${id}`],
      ['post', '/access/import', { csv: 'person,app,level\nX,Y,Read', apply: true }],
    ];
    for (const [method, path, body] of attempts) {
      expect([path, (await member(method, path, body)).status]).toEqual([path, 403]);
    }
  });
});

describe('two organizations', () => {
  it('cannot see or change anything of each other', async () => {
    const personId = await add(call, 'people', { name: 'Imran', email: 'imran@example.com' });
    const appId = await add(call, 'apps', { name: 'GitHub' });
    await call('put', '/access/grants', { personId, appId, level: 'READ' });
    const invite = await call('post', '/auth/invite', { email: 'invited@example.com', role: 'MEMBER' });
    const inviteId = invite.body.data.invite.id;
    const userId = (await call('get', '/auth/me')).body.data.user.id;
    const before = await map(call);
    const grantId = before.grants[0].id;

    const { call: other, organizationId: otherId } = await newCompany('other@example.com');
    expect(await map(other)).toEqual({ people: [], apps: [], grants: [] });
    expect((await other('get', '/users')).body.data.map((u: any) => u.email)).toEqual(['other@example.com']);
    expect((await other('get', '/users/invites')).body.data).toEqual([]);
    expect((await other('get', '/audit-logs')).body.data.map((l: any) => l.action)).toEqual([
      AuditAction.ORGANIZATION_CREATED,
    ]);
    expect((await other('get', '/audit-logs?user=owner')).body.data).toHaveLength(1); // "The Owner" of their own

    const ownPerson = await add(other, 'people', { name: 'Imran', email: 'imran@example.com' });
    const ownApp = await add(other, 'apps', { name: 'GitHub' });
    const attempts: [Method, string, object?][] = [
      ['put', `/access/people/${personId}`, { name: 'Changed' }],
      ['delete', `/access/people/${personId}`],
      ['put', `/access/apps/${appId}`, { name: 'Changed' }],
      ['delete', `/access/apps/${appId}`],
      ['delete', `/access/grants/${grantId}`],
      ['put', '/access/grants', { personId, appId: ownApp, level: 'ADMIN' }],
      ['put', '/access/grants', { personId: ownPerson, appId, level: 'ADMIN' }],
      ['get', `/users/${userId}`],
      ['patch', `/users/${userId}/role`, { role: 'MEMBER' }],
      ['patch', `/users/${userId}/status`, { status: 'INACTIVE' }],
      ['post', `/auth/invites/${inviteId}/renew`],
      ['delete', `/auth/invites/${inviteId}`],
    ];
    for (const [method, path, body] of attempts) {
      expect([method, path, (await other(method, path, body)).status]).toEqual([method, path, 404]);
    }
    await other('post', '/access/import', { csv: 'person,email,app,level\nImran,imran@example.com,GitHub,Admin', apply: true });

    expect(await map(call)).toEqual(before);
    expect((await call('get', '/auth/me')).status).toBe(200);
    expect((await map(other)).grants).toMatchObject([{ personId: ownPerson, appId: ownApp, level: 'ADMIN' }]);
    expect(await Grant.countDocuments({ organizationId: otherId })).toBe(1);
  });

  it.each([
    ['find', () => Person.find({ name: 'x' })],
    ['findById', () => Person.findById(organizationId)],
    ['an operator', () => Grant.find({ organizationId: { $ne: organizationId } } as any)],
    ['updateMany', () => ManagedApp.updateMany({}, { name: 'x' })],
    ['deleteMany', () => AuditLog.deleteMany({})],
    ['countDocuments', () => Grant.countDocuments()],
    ['estimatedDocumentCount', () => Person.estimatedDocumentCount()],
    ['aggregate', () => Grant.aggregate([{ $match: {} }])],
  ])('a query without an organization fails: %s', async (_name, query) => {
    await expect(query()).rejects.toThrow(/organization/i);
  });
});

describe('CSV import', () => {
  const HEADER = 'Person,Email,Job title,App,Level,Ends on\n';
  const send = async (rows: string, apply = true, header = HEADER) =>
    call('post', '/access/import', { csv: header + rows, apply });

  it('previews without saving, then adds everything once', async () => {
    const rows = [
      '"Rahman, Nadia",nadia@example.com,Lead,GitHub,admin,',
      '"Rahman, Nadia",nadia@example.com,Lead,AWS,Read,2026-12-31',
      'Imran,,Backend,github,Write,',
    ].join('\n');
    const preview = (await send(rows, false)).body.data;
    expect(preview).toEqual({
      applied: false,
      newPeople: ['Rahman, Nadia', 'Imran'],
      newApps: ['GitHub', 'AWS'],
      given: 3,
      changed: 0,
      unchanged: 0,
      errors: [],
    });
    expect((await map(call)).people).toEqual([]);

    expect((await send(rows)).body.data).toEqual({ ...preview, applied: true });
    const saved = await map(call);
    expect([saved.people.length, saved.apps.length, saved.grants.length]).toEqual([2, 2, 3]);
    expect((await actions(organizationId)).filter((a) => a === AuditAction.ACCESS_GIVEN)).toHaveLength(3);

    expect((await send(rows)).body.data).toMatchObject({ newPeople: [], newApps: [], given: 0, unchanged: 3 });
    expect((await send('Imran,,,GitHub,Admin,2026-12-30')).body.data).toMatchObject({ changed: 1, given: 0 });
    expect((await map(call)).grants).toHaveLength(3);
  });

  it('saves nothing if one row is wrong, and names every wrong row', async () => {
    const res = await send(
      ['Good,,,GitHub,Read,', ',,,GitHub,Read,', 'A,not-an-email,,GitHub,Read,', 'B,,,GitHub,Boss,', 'C,,,GitHub,Read,31/12/2026', 'good,,,GITHUB,Write,'].join('\n')
    );
    expect(res.body.data.applied).toBe(false);
    expect(res.body.data.errors.map((e: any) => e.row)).toEqual([3, 4, 5, 6, 7]);
    expect(await map(call)).toEqual({ people: [], apps: [], grants: [] });
  });

  it('asks for an email when a name is not enough', async () => {
    await add(call, 'people', { name: 'Imran', email: 'one@example.com' });
    await add(call, 'people', { name: 'Imran', email: 'two@example.com' });
    await add(call, 'people', { name: 'Sadia' });
    const { errors } = (await send('Imran,,,GitHub,Read,\nSadia,sadia@example.com,,GitHub,Read,')).body.data;
    expect(errors).toHaveLength(2);
    expect((await send('Imran,two@example.com,,GitHub,Read,')).body.data.applied).toBe(true);
  });

  it.each([
    ['a missing column', 'person,app\nA,B'],
    ['no rows', 'person,app,level\n'],
    ['broken quotes', 'person,app,level\n"A,B,Read'],
    ['too many rows', `person,app,level\n${'A,B,Read\n'.repeat(1001)}`],
  ])('rejects %s', async (_name, csv) => {
    expect((await call('post', '/access/import', { csv, apply: false })).status).toBe(400);
  });

  it('stops at the limit of people', async () => {
    const rows = Array.from({ length: 501 }, (_, i) => `Person ${i},,,GitHub,Read,`).join('\n');
    expect((await send(rows)).status).toBe(409);
    expect((await map(call)).people).toEqual([]);
  });

  it('cannot leave access behind when a person is deleted during the import', async () => {
    const { id } = { id: await add(call, 'people', { name: 'Imran' }) };
    const actor = { organizationId, userId: (await call('get', '/auth/me')).body.data.user.id };
    await Promise.all([
      AccessService.importCsv(actor, 'person,app,level\nImran,GitHub,Read', true),
      AccessService.deletePerson(actor, id).catch(() => undefined),
    ]);
    const { people, grants } = await map(call);
    expect(people).toHaveLength(1);
    expect(grants[0].personId).toBe(people[0].id);
  });
});
