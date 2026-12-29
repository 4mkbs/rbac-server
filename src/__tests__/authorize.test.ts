import { Response } from 'express';
import { requireAtLeast } from '../middleware';
import { AuthenticatedRequest } from '../types';
import { UserRole } from '../types/enums';

const { MEMBER, MANAGER, OWNER } = UserRole;

it.each([
  [MEMBER, MEMBER, true],
  [MEMBER, MANAGER, false],
  [MANAGER, MEMBER, true],
  [MANAGER, MANAGER, true],
  [MANAGER, OWNER, false],
  [OWNER, MANAGER, true],
])('%s on a route needing %s: allowed=%s', (role, minimum, allowed) => {
  const next = jest.fn();
  requireAtLeast(minimum)({ user: { role } } as AuthenticatedRequest, {} as Response, next);
  expect(next.mock.calls[0][0] === undefined).toBe(allowed);
});
