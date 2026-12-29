import { Router } from 'express';
import { AuthController } from '../controllers';
import {
  authenticate,
  isOwner,
  validate,
  authLimiter,
  inviteLimiter,
  loginValidator,
  inviteValidator,
  inviteIdValidator,
  sessionIdValidator,
  registerValidator,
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

// POST /auth/register (new organization, and its first owner)
router.post(
  '/register',
  authLimiter,
  rejectUntrustedOrigin,
  registerValidator,
  validate,
  AuthController.register
);

// POST /auth/invite (Owner only)
router.post(
  '/invite',
  inviteLimiter,
  authenticate,
  isOwner,
  inviteValidator,
  validate,
  AuthController.createInvite
);

// POST /auth/invites/:id/renew (Owner only)
router.post(
  '/invites/:id/renew',
  inviteLimiter,
  authenticate,
  isOwner,
  inviteIdValidator,
  validate,
  AuthController.renewInvite
);

// DELETE /auth/invites/:id (Owner only)
router.delete(
  '/invites/:id',
  authenticate,
  isOwner,
  inviteIdValidator,
  validate,
  AuthController.cancelInvite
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

// GET /auth/sessions
router.get('/sessions', authenticate, AuthController.getSessions);

// DELETE /auth/sessions (every session except the current one)
router.delete('/sessions', authenticate, AuthController.endOtherSessions);

// DELETE /auth/sessions/:id
router.delete(
  '/sessions/:id',
  authenticate,
  sessionIdValidator,
  validate,
  AuthController.endSession
);

// GET /auth/me
router.get(
  '/me',
  authenticate,
  AuthController.getMe
);

export default router;
