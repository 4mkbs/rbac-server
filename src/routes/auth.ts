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
  requireTrustedOrigin,
  rejectUntrustedOrigin,
} from '../middleware';

const router: Router = Router();

// POST /auth/login
router.post(
  '/login',
  authLimiter,
  rejectUntrustedOrigin,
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
  rejectUntrustedOrigin,
  registerViaInviteValidator,
  validate,
  AuthController.registerViaInvite
);

// POST /auth/refresh-token
router.post(
  '/refresh-token',
  requireTrustedOrigin,
  AuthController.refreshToken
);

// POST /auth/logout
router.post(
  '/logout',
  requireTrustedOrigin,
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
