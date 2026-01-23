import { Request, Response, NextFunction } from 'express';
import { User, Invite } from '../models';
import { AuthenticatedRequest } from '../types';
import { UserRole, UserStatus, AuditAction } from '../types/enums';
import {
  AppError,
  generateTokens,
  generateInviteToken,
  getInviteExpiryDate,
  verifyRefreshToken,
} from '../utils';
import { config } from '../config';
import { AuditService } from '../services';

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

      // Generate tokens
      const { accessToken, refreshToken } = generateTokens(
        user._id.toString(),
        user.email,
        user.role,
        user.tokenVersion
      );

      // Log audit
      await AuditService.log({
        action: AuditAction.USER_LOGIN,
        userId: user._id.toString(),
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
      });

      res.json({
        success: true,
        message: 'Login successful',
        data: {
          user: {
            id: user._id,
            name: user.name,
            email: user.email,
            role: user.role,
            status: user.status,
          },
          accessToken,
          refreshToken,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  // POST /auth/invite (Admin only)
  static async createInvite(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { email, role } = req.body;

      // Check if user already exists
      const existingUser = await User.findOne({ email });
      if (existingUser) {
        throw AppError.conflict('User with this email already exists');
      }

      // Check if there's an active invite for this email
      const existingInvite = await Invite.findOne({
        email,
        acceptedAt: null,
        expiresAt: { $gt: new Date() },
      });

      if (existingInvite) {
        throw AppError.conflict('An active invite already exists for this email');
      }

      // Create invite
      const token = generateInviteToken();
      const expiresAt = getInviteExpiryDate(config.invite.expiryHours);

      const invite = new Invite({
        email,
        role,
        token,
        expiresAt,
        createdBy: req.user!.userId,
      });

      await invite.save();

      // Log audit
      await AuditService.log({
        action: AuditAction.INVITE_CREATED,
        userId: req.user!.userId,
        targetId: invite._id.toString(),
        targetType: 'Invite',
        details: { email, role },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
      });

      // In real application, send email here
      // For simulation, return token in response
      res.status(201).json({
        success: true,
        message: 'Invite created successfully',
        data: {
          invite: {
            id: invite._id,
            email: invite.email,
            role: invite.role,
            token: invite.token, // In production, don't return token - send via email
            expiresAt: invite.expiresAt,
          },
          // Simulated invite link
          inviteLink: `${config.frontendUrl}/register?token=${token}`,
        },
      });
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
        token,
        acceptedAt: null,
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

      // Generate tokens
      const { accessToken, refreshToken } = generateTokens(
        user._id.toString(),
        user.email,
        user.role,
        user.tokenVersion
      );

      // Log audit
      await AuditService.log({
        action: AuditAction.USER_CREATED,
        userId: user._id.toString(),
        targetId: user._id.toString(),
        targetType: 'User',
        details: { email: user.email, role: user.role, invitedVia: invite._id },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
      });

      await AuditService.log({
        action: AuditAction.INVITE_ACCEPTED,
        userId: user._id.toString(),
        targetId: invite._id.toString(),
        targetType: 'Invite',
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
      });

      res.status(201).json({
        success: true,
        message: 'Registration successful',
        data: {
          user: {
            id: user._id,
            name: user.name,
            email: user.email,
            role: user.role,
            status: user.status,
          },
          accessToken,
          refreshToken,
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
      const { refreshToken } = req.body;

      // Verify refresh token
      const decoded = verifyRefreshToken(refreshToken);

      // Find user
      const user = await User.findById(decoded.userId);

      if (!user) {
        throw AppError.unauthorized('User not found');
      }

      if (user.status === UserStatus.INACTIVE) {
        throw AppError.forbidden('Your account has been deactivated');
      }

      // Check token version (for invalidation)
      if (user.tokenVersion !== decoded.tokenVersion) {
        throw AppError.unauthorized('Token has been revoked');
      }

      // Generate new tokens
      const tokens = generateTokens(
        user._id.toString(),
        user.email,
        user.role,
        user.tokenVersion
      );

      res.json({
        success: true,
        message: 'Token refreshed successfully',
        data: {
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
        },
      });
    } catch (error: any) {
      if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
        next(AppError.unauthorized('Invalid or expired refresh token'));
      } else {
        next(error);
      }
    }
  }

  // POST /auth/logout
  static async logout(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      // Increment token version to invalidate all refresh tokens
      await User.findByIdAndUpdate(req.user!.userId, {
        $inc: { tokenVersion: 1 },
      });

      // Log audit
      await AuditService.log({
        action: AuditAction.USER_LOGOUT,
        userId: req.user!.userId,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
      });

      res.json({
        success: true,
        message: 'Logged out successfully',
      });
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
          user: {
            id: user._id,
            name: user.name,
            email: user.email,
            role: user.role,
            status: user.status,
            createdAt: user.createdAt,
          },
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
        token,
        acceptedAt: null,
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
