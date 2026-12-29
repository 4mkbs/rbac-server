import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../types';
import { UserRole } from '../types/enums';
import { AppError } from '../utils';

const ROLE_RANK: Record<UserRole, number> = {
  [UserRole.MEMBER]: 1,
  [UserRole.MANAGER]: 2,
  [UserRole.OWNER]: 3,
};

/** Allow the given role and every role above it. */
export const requireAtLeast = (minimumRole: UserRole) => {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(AppError.unauthorized('Authentication required'));
    }

    if (!(ROLE_RANK[req.user.role] >= ROLE_RANK[minimumRole])) {
      return next(
        AppError.forbidden('You do not have permission to perform this action')
      );
    }

    next();
  };
};

export const isOwner = requireAtLeast(UserRole.OWNER);
