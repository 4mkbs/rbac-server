import { Response } from 'express';
import { requireAtLeast } from '../middleware';
import { AuthenticatedRequest } from '../types';
import { UserRole } from '../types/enums';

const { STAFF, MANAGER, ADMIN } = UserRole;

it.each([
  [STAFF, STAFF, true],
  [STAFF, MANAGER, false],
  [MANAGER, STAFF, true],
  [MANAGER, MANAGER, true],
  [MANAGER, ADMIN, false],
  [ADMIN, MANAGER, true],
])('%s on a route needing %s: allowed=%s', (role, minimum, allowed) => {
  const next = jest.fn();
  requireAtLeast(minimum)({ user: { role } } as AuthenticatedRequest, {} as Response, next);
  expect(next.mock.calls[0][0] === undefined).toBe(allowed);
});
