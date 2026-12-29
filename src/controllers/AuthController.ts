import { Request, Response, NextFunction } from 'express';
import { IUser, Invite, Organization, User } from '../models';
import { AuthenticatedRequest } from '../types';
import { UserRole, UserStatus, AuditAction } from '../types/enums';
import {
  AppError,
  generateInviteToken,
  hashInviteToken,
  getInviteExpiryDate,
  REFRESH_COOKIE,
  setRefreshCookie,
  clearRefreshCookie,
  inTransaction,
} from '../utils';
import { config } from '../config';
import { AuditService, TokenService } from '../services';

const clientInfo = (req: Request) => ({
  ipAddress: req.ip,
  userAgent: req.get('User-Agent'),
});

/** The signed-in person, as the client sees them. */
const accountOf = async (user: IUser) => {
  const organization = await Organization.findById(user.organizationId);
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    organization: { id: user.organizationId, name: organization?.name },
  };
};

const inviteLinkFor = (token: string): string =>
  `${config.frontendUrl}/register?token=${token}`;

const activeInvite = () => ({
  acceptedAt: null,
  cancelledAt: null,
  expiresAt: { $gt: new Date() },
});

/** Throw if this address already has an account or another usable invite. */
const assertCanInvite = async (email: string, exceptInviteId?: string): Promise<void> => {
  if (await User.exists({ email })) {
    throw AppError.conflict('User with this email already exists');
  }
  const other = await Invite.exists({
    email,
    ...activeInvite(),
    ...(exceptInviteId && { _id: { $ne: exceptInviteId } }),
  });
  if (other) {
    throw AppError.conflict('An active invite already exists for this email');
  }
};

export class AuthController {
  // POST /auth/login
  static async login(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { email, password } = req.body;

      // Find user with password field
      const user = await User.findOne({ email }).select('+password');

      if (!user) {
        throw AppError.unauthorized('Invalid email or password');
      }

      // Check if user is active
      if (user.status === UserStatus.INACTIVE) {
        throw AppError.forbidden('Your account has been deactivated');
      }

      // Verify password
      const isMatch = await user.comparePassword(password);

      if (!isMatch) {
        throw AppError.unauthorized('Invalid email or password');
      }

      const tokens = await TokenService.startSession(user, clientInfo(req));

      // Log audit
      await AuditService.log({
        organizationId: user.organizationId.toString(),
        action: AuditAction.USER_LOGIN,
        userId: user._id.toString(),
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
      });

      setRefreshCookie(res, tokens.refreshToken, tokens.refreshExpiresAt);
      res.json({
        success: true,
        message: 'Login successful',
        data: {
          user: await accountOf(user),
          accessToken: tokens.accessToken,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  // POST /auth/register (new organization, and its first owner)
  static async register(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { organizationName, name, email, password } = req.body;

      if (await User.exists({ email })) {
        throw AppError.conflict('An account with this email already exists');
      }

      const user = await inTransaction(async (session) => {
        const organization = new Organization({ name: organizationName });
        await organization.save({ session });
        const owner = new User({
          organizationId: organization._id,
          name,
          email,
          password,
          role: UserRole.OWNER,
          invitedAt: new Date(),
        });
        await owner.save({ session });
        await AuditService.log(
          {
            organizationId: organization._id.toString(),
            action: AuditAction.ORGANIZATION_CREATED,
            userId: owner._id.toString(),
            targetId: organization._id.toString(),
            targetType: 'Organization',
            details: { name: organizationName },
            ...clientInfo(req),
          },
          session
        );
        return owner;
      });

      const tokens = await TokenService.startSession(user, clientInfo(req));
      setRefreshCookie(res, tokens.refreshToken, tokens.refreshExpiresAt);
      res.status(201).json({
        success: true,
        message: 'Organization created',
        data: { user: await accountOf(user), accessToken: tokens.accessToken },
      });
    } catch (error) {
      next(error);
    }
  }

  // POST /auth/invite (Owner only)
  static async createInvite(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { email, role } = req.body;

      await assertCanInvite(email);

      // Create invite
      const token = generateInviteToken();
      const expiresAt = getInviteExpiryDate(config.invite.expiryHours);

      const invite = new Invite({
        organizationId: req.user!.organizationId,
        email,
        role,
        token: hashInviteToken(token),
        expiresAt,
        createdBy: req.user!.userId,
      });

      await invite.save();

      // Log audit
      await AuditService.log({
        organizationId: req.user!.organizationId,
        action: AuditAction.INVITE_CREATED,
        userId: req.user!.userId,
        targetId: invite._id.toString(),
        targetType: 'Invite',
        details: { email, role },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
      });

      // Nothing is emailed. The owner passes the link on, and it is shown only
      // here because the database keeps just the hash.
      res.status(201).json({
        success: true,
        message: 'Invite created successfully',
        data: {
          invite: {
            id: invite._id,
            email: invite.email,
            role: invite.role,
            expiresAt: invite.expiresAt,
          },
          inviteLink: inviteLinkFor(token),
        },
      });
    } catch (error) {
      next(error);
    }
  }

  // POST /auth/invites/:id/renew (Owner only)
  static async renewInvite(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const invite = await Invite.findOne({
        _id: req.params.id,
        organizationId: req.user!.organizationId,
        acceptedAt: null,
        cancelledAt: null,
      });
      if (!invite) {
        throw AppError.notFound('Invite not found, or already accepted or cancelled');
      }
      await assertCanInvite(invite.email, invite._id.toString());

      // Replacing the hash makes the previous link stop working
      const token = generateInviteToken();
      invite.token = hashInviteToken(token);
      invite.expiresAt = getInviteExpiryDate(config.invite.expiryHours);
      await invite.save();

      await AuditService.log({
        organizationId: req.user!.organizationId,
        action: AuditAction.INVITE_RENEWED,
        userId: req.user!.userId,
        targetId: invite._id.toString(),
        targetType: 'Invite',
        details: { email: invite.email, role: invite.role },
        ...clientInfo(req),
      });

      res.json({
        success: true,
        message: 'New invite link created',
        data: { inviteLink: inviteLinkFor(token), expiresAt: invite.expiresAt },
      });
    } catch (error) {
      next(error);
    }
  }

  // DELETE /auth/invites/:id (Owner only)
  static async cancelInvite(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const invite = await Invite.findOneAndUpdate(
        {
          _id: req.params.id,
          organizationId: req.user!.organizationId,
          acceptedAt: null,
          cancelledAt: null,
        },
        { cancelledAt: new Date() }
      );
      if (!invite) {
        throw AppError.notFound('Invite not found, or already accepted or cancelled');
      }

      await AuditService.log({
        organizationId: req.user!.organizationId,
        action: AuditAction.INVITE_CANCELLED,
        userId: req.user!.userId,
        targetId: invite._id.toString(),
        targetType: 'Invite',
        details: { email: invite.email, role: invite.role },
        ...clientInfo(req),
      });

      res.json({ success: true, message: 'Invite cancelled' });
    } catch (error) {
      next(error);
    }
  }

  // POST /auth/register-via-invite
  static async registerViaInvite(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { token, name, password } = req.body;

      // Find valid invite
      const invite = await Invite.findOne({
        token: hashInviteToken(token),
        acceptedAt: null,
        cancelledAt: null,
      });

      if (!invite) {
        throw AppError.notFound('Invalid or expired invite token');
      }

      // Check if invite is expired
      if (invite.isExpired()) {
        throw AppError.badRequest('Invite has expired');
      }

      // Check if user already exists
      const existingUser = await User.findOne({ email: invite.email });
      if (existingUser) {
        throw AppError.conflict('User with this email already exists');
      }

      // Create user
      const user = new User({
        organizationId: invite.organizationId,
        name,
        email: invite.email,
        password,
        role: invite.role,
        status: UserStatus.ACTIVE,
        invitedAt: invite.createdAt,
      });

      await user.save();

      // Mark invite as accepted
      invite.acceptedAt = new Date();
      await invite.save();

      const tokens = await TokenService.startSession(user, clientInfo(req));

      // Log audit
      await AuditService.log({
        organizationId: user.organizationId.toString(),
        action: AuditAction.USER_CREATED,
        userId: user._id.toString(),
        targetId: user._id.toString(),
        targetType: 'User',
        details: { email: user.email, role: user.role, invitedVia: invite._id },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
      });

      await AuditService.log({
        organizationId: user.organizationId.toString(),
        action: AuditAction.INVITE_ACCEPTED,
        userId: user._id.toString(),
        targetId: invite._id.toString(),
        targetType: 'Invite',
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
      });

      setRefreshCookie(res, tokens.refreshToken, tokens.refreshExpiresAt);
      res.status(201).json({
        success: true,
        message: 'Registration successful',
        data: {
          user: await accountOf(user),
          accessToken: tokens.accessToken,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  // POST /auth/refresh-token
  static async refreshToken(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const currentToken = req.cookies?.[REFRESH_COOKIE];

      if (!currentToken) {
        throw AppError.unauthorized('Refresh token is required');
      }

      const { user, tokens } = await TokenService.rotate(
        currentToken,
        clientInfo(req)
      );

      setRefreshCookie(res, tokens.refreshToken, tokens.refreshExpiresAt);
      res.json({
        success: true,
        message: 'Token refreshed successfully',
        data: {
          user: await accountOf(user),
          accessToken: tokens.accessToken,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  // POST /auth/logout
  static async logout(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      // Other devices stay signed in. They are listed on the sessions page.
      await TokenService.end(req.user!.userId, req.user!.sessionId);

      // Log audit
      await AuditService.log({
        organizationId: req.user!.organizationId,
        action: AuditAction.USER_LOGOUT,
        userId: req.user!.userId,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
      });

      clearRefreshCookie(res);
      res.json({
        success: true,
        message: 'Logged out successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  // GET /auth/sessions
  static async getSessions(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const sessions = await TokenService.listActive(req.user!.userId);

      res.json({
        success: true,
        data: sessions.map((session) => ({
          id: session._id,
          ipAddress: session.ipAddress,
          userAgent: session.userAgent,
          signedInAt: session.createdAt,
          lastUsedAt: session.updatedAt,
          isCurrent: session._id.toString() === req.user!.sessionId,
        })),
      });
    } catch (error) {
      next(error);
    }
  }

  // DELETE /auth/sessions/:id
  static async endSession(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { id } = req.params;
      if (id === req.user!.sessionId) {
        throw AppError.badRequest('Use sign out to end the current session');
      }
      if (!(await TokenService.end(req.user!.userId, id))) {
        throw AppError.notFound('Session not found');
      }

      await AuditService.log({
        organizationId: req.user!.organizationId,
        action: AuditAction.SESSION_ENDED,
        userId: req.user!.userId,
        targetId: id,
        targetType: 'Session',
        ...clientInfo(req),
      });

      res.json({ success: true, message: 'Session ended' });
    } catch (error) {
      next(error);
    }
  }

  // DELETE /auth/sessions (every session except the current one)
  static async endOtherSessions(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const ended = await TokenService.endAll(req.user!.userId, req.user!.sessionId);

      if (ended > 0) {
        await AuditService.log({
          organizationId: req.user!.organizationId,
          action: AuditAction.SESSION_ENDED,
          userId: req.user!.userId,
          targetType: 'Session',
          details: { ended },
          ...clientInfo(req),
        });
      }

      res.json({ success: true, message: 'Other sessions ended', data: { ended } });
    } catch (error) {
      next(error);
    }
  }

  // GET /auth/me
  static async getMe(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const user = await User.findById(req.user!.userId);

      if (!user) {
        throw AppError.notFound('User not found');
      }

      res.json({
        success: true,
        data: {
          user: await accountOf(user),
        },
      });
    } catch (error) {
      next(error);
    }
  }

  // GET /auth/validate-invite/:token
  static async validateInvite(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { token } = req.params;

      const invite = await Invite.findOne({
        token: hashInviteToken(token),
        acceptedAt: null,
        cancelledAt: null,
      });

      if (!invite) {
        throw AppError.notFound('Invalid or expired invite token');
      }

      if (invite.isExpired()) {
        throw AppError.badRequest('Invite has expired');
      }

      res.json({
        success: true,
        data: {
          email: invite.email,
          role: invite.role,
          expiresAt: invite.expiresAt,
        },
      });
    } catch (error) {
      next(error);
    }
  }
}
