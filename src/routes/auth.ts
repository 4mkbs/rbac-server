import { Router } from 'express';
import { AuthController } from '../controllers';
import {
  authenticate,
  isAdmin,
  validate,
  authLimiter,
  inviteLimiter,
  loginValidator,
  inviteValidator,
  registerViaInviteValidator,
  refreshTokenValidator,
} from '../middleware';

const router = Router();

// POST /auth/login
router.post(
  '/login',
  authLimiter,
  loginValidator,
  validate,
  AuthController.login
);

// POST /auth/invite (Admin only)
router.post(
  '/invite',
  inviteLimiter,
  authenticate,
  isAdmin,
  inviteValidator,
  validate,
  AuthController.createInvite
);

// GET /auth/validate-invite/:token
router.get(
  '/validate-invite/:token',
  AuthController.validateInvite
);

// POST /auth/register-via-invite
router.post(
  '/register-via-invite',
  authLimiter,
  registerViaInviteValidator,
  validate,
  AuthController.registerViaInvite
);

// POST /auth/refresh-token
router.post(
  '/refresh-token',
  refreshTokenValidator,
  validate,
  AuthController.refreshToken
);

// POST /auth/logout
router.post(
  '/logout',
  authenticate,
  AuthController.logout
);

// GET /auth/me
router.get(
  '/me',
  authenticate,
  AuthController.getMe
);

export default router;
