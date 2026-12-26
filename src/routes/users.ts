import { Router } from 'express';
import { UserController } from '../controllers';
import {
  authenticate,
  isAdmin,
  validate,
  userIdValidator,
  updateUserRoleValidator,
  updateUserStatusValidator,
  getUsersQueryValidator,
  getInvitesQueryValidator,
} from '../middleware';

const router: Router = Router();

// All routes require authentication and admin role
router.use(authenticate);
router.use(isAdmin);

// GET /users (Admin only, paginated)
router.get(
  '/',
  getUsersQueryValidator,
  validate,
  UserController.getUsers
);

// GET /users/invites (Admin only)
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

// PATCH /users/:id/role (Admin only)
router.patch(
  '/:id/role',
  updateUserRoleValidator,
  validate,
  UserController.updateUserRole
);

// PATCH /users/:id/status (Admin only)
router.patch(
  '/:id/status',
  updateUserStatusValidator,
  validate,
  UserController.updateUserStatus
);

export default router;
