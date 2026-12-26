import request from 'supertest';
import app from '../app';
import { Project, User } from '../models';
import { ProjectStatus, UserRole, UserStatus } from '../types/enums';

const { STAFF, MANAGER, ADMIN } = UserRole;
const tokens = {} as Record<UserRole, string>;
let projectId: string;

beforeEach(async () => {
  for (const role of [STAFF, MANAGER, ADMIN]) {
    const email = `${role.toLowerCase()}@example.com`;
    const password = 'Password123';
    await User.create({
      name: role,
      email,
      password,
      role,
      status: UserStatus.ACTIVE,
      invitedAt: new Date(),
    });
    const res = await request(app).post('/api/auth/login').send({ email, password });
    tokens[role] = res.body.data.accessToken;
  }
  const createdBy = (await User.findOne({ role: ADMIN }))!._id;
  projectId = (await Project.create({ name: 'Alpha (v1)', createdBy }))._id.toString();
  await Project.create({
    name: 'Removed',
    createdBy,
    isDeleted: true,
    status: ProjectStatus.DELETED,
  });
});

const as = (role: UserRole, method: 'get' | 'post' | 'patch' | 'delete', path: string) =>
  request(app)[method](`/api${path}`).set('Authorization', `Bearer ${tokens[role]}`);

describe('project permissions', () => {
  it.each([
    [STAFF, 201, 403, 403, 403],
    [MANAGER, 201, 200, 403, 403],
    [ADMIN, 201, 200, 200, 200],
  ])('%s: create %i, edit %i, delete %i, restore %i', async (role, create, edit, del, restore) => {
    const path = `/projects/${projectId}`;
    expect((await as(role, 'post', '/projects').send({ name: 'New' })).status).toBe(create);
    expect((await as(role, 'patch', path).send({ name: 'Renamed' })).status).toBe(edit);
    expect((await as(role, 'delete', path)).status).toBe(del);
    expect((await as(role, 'patch', `${path}/restore`)).status).toBe(restore);
  });
});

describe('project list', () => {
  const names = async (role: UserRole, query: string) => {
    const res = await as(role, 'get', `/projects?${query}`);
    expect(res.status).toBe(200);
    return res.body.data.map((p: { name: string }) => p.name).sort();
  };

  it('shows deleted projects only to an admin who asks for them', async () => {
    expect(await names(ADMIN, 'includeDeleted=true')).toEqual(['Alpha (v1)', 'Removed']);
    expect(await names(ADMIN, 'includeDeleted=false')).toEqual(['Alpha (v1)']);
    expect(await names(MANAGER, 'includeDeleted=true')).toEqual(['Alpha (v1)']);
  });

  it('treats search text literally', async () => {
    expect(await names(STAFF, 'search=(v1)')).toEqual(['Alpha (v1)']);
    expect(await names(STAFF, 'search=(')).toEqual(['Alpha (v1)']);
    expect(await names(STAFF, 'search=.*z')).toEqual([]);
  });

  it.each([
    ['/projects?sortBy=createdBy'],
    ['/users?sortBy=password'],
    ['/users?sortOrder=sideways'],
    ['/users/invites?limit=100000'],
  ])('rejects %s', async (path) => {
    expect((await as(ADMIN, 'get', path)).status).toBe(400);
  });
});
