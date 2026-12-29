import { Router } from 'express';
import { UserController } from '../controllers';
import {
  authenticate,
  isOwner,
  validate,
  userIdValidator,
  updateUserRoleValidator,
  updateUserStatusValidator,
  getUsersQueryValidator,
  getInvitesQueryValidator,
} from '../middleware';

const router: Router = Router();

// All routes require authentication and the owner role
router.use(authenticate);
router.use(isOwner);

// GET /users (Owner only, paginated)
router.get(
  '/',
  getUsersQueryValidator,
  validate,
  UserController.getUsers
);

// GET /users/invites (Owner only)
router.get(
  '/invites',
  getInvitesQueryValidator,
  validate,
  UserController.getInvites
);

// GET /users/:id
router.get(
  '/:id',
  userIdValidator,
  validate,
  UserController.getUserById
);

// PATCH /users/:id/role (Owner only)
router.patch(
  '/:id/role',
  updateUserRoleValidator,
  validate,
  UserController.updateUserRole
);

// PATCH /users/:id/status (Owner only)
router.patch(
  '/:id/status',
  updateUserStatusValidator,
  validate,
  UserController.updateUserStatus
);

export default router;
