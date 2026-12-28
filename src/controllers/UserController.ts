import { Response, NextFunction } from 'express';
import { User } from '../models';
import { AuthenticatedRequest } from '../types';
import { UserRole, UserStatus, AuditAction } from '../types/enums';
import { AppError, createPaginatedResponse, escapeRegex } from '../utils';
import { AuditService, TokenService } from '../services';
import mongoose from 'mongoose';

interface GetUsersQuery {
  page?: string;
  limit?: string;
  search?: string;
  role?: UserRole;
  status?: UserStatus;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export class UserController {
  // GET /users (Admin only, paginated)
  static async getUsers(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const {
        page = '1',
        limit = '10',
        search,
        role,
        status,
        sortBy = 'createdAt',
        sortOrder = 'desc',
      } = req.query as GetUsersQuery;

      const pageNum = parseInt(page, 10);
      const limitNum = parseInt(limit, 10);
      const skip = (pageNum - 1) * limitNum;

      // Build query
      const query: any = {};

      if (search) {
        const pattern = escapeRegex(search);
        query.$or = [
          { name: { $regex: pattern, $options: 'i' } },
          { email: { $regex: pattern, $options: 'i' } },
        ];
      }

      if (role) {
        query.role = role;
      }

      if (status) {
        query.status = status;
      }

      // Build sort
      const sort: any = {};
      sort[sortBy] = sortOrder === 'asc' ? 1 : -1;

      // Execute query
      const [users, total] = await Promise.all([
        User.find(query).sort(sort).skip(skip).limit(limitNum),
        User.countDocuments(query),
      ]);

      res.json({
        success: true,
        ...createPaginatedResponse(users, { page: pageNum, limit: limitNum, total }),
      });
    } catch (error) {
      next(error);
    }
  }

  // GET /users/:id
  static async getUserById(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { id } = req.params;

      const user = await User.findById(id);

      if (!user) {
        throw AppError.notFound('User not found');
      }

      res.json({
        success: true,
        data: user,
      });
    } catch (error) {
      next(error);
    }
  }

  // PATCH /users/:id/role (Admin only)
  static async updateUserRole(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { id } = req.params;
      const { role } = req.body;

      // Prevent self role change
      if (id === req.user!.userId) {
        throw AppError.badRequest('You cannot change your own role');
      }

      const user = await User.findById(id);

      if (!user) {
        throw AppError.notFound('User not found');
      }

      const oldRole = user.role;
      user.role = role;
      await user.save();

      // Log audit
      await AuditService.log({
        action: AuditAction.USER_ROLE_CHANGED,
        userId: req.user!.userId,
        targetId: user._id.toString(),
        targetType: 'User',
        details: { oldRole, newRole: role },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
      });

      res.json({
        success: true,
        message: 'User role updated successfully',
        data: user,
      });
    } catch (error) {
      next(error);
    }
  }

  // PATCH /users/:id/status (Admin only)
  static async updateUserStatus(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { id } = req.params;
      const { status } = req.body;

      // Prevent self status change
      if (id === req.user!.userId) {
        throw AppError.badRequest('You cannot change your own status');
      }

      const user = await User.findById(id);

      if (!user) {
        throw AppError.notFound('User not found');
      }

      const oldStatus = user.status;
      user.status = status;

      // If deactivating, increment token version to invalidate all tokens
      if (status === UserStatus.INACTIVE) {
        user.tokenVersion += 1;
      }

      await user.save();

      if (status === UserStatus.INACTIVE) {
        await TokenService.endAll(id);
      }

      // Log audit
      await AuditService.log({
        action: AuditAction.USER_STATUS_CHANGED,
        userId: req.user!.userId,
        targetId: user._id.toString(),
        targetType: 'User',
        details: { oldStatus, newStatus: status },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
      });

      res.json({
        success: true,
        message: 'User status updated successfully',
        data: user,
      });
    } catch (error) {
      next(error);
    }
  }

  // GET /users/invites (Admin only)
  static async getInvites(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const {
        page = '1',
        limit = '10',
        status,
      } = req.query as { page?: string; limit?: string; status?: string };

      const pageNum = parseInt(page, 10);
      const limitNum = parseInt(limit, 10);
      const skip = (pageNum - 1) * limitNum;

      // Build query based on status filter
      const query: any = {};
      
      if (status === 'pending') {
        query.acceptedAt = null;
        query.cancelledAt = null;
        query.expiresAt = { $gt: new Date() };
      } else if (status === 'accepted') {
        query.acceptedAt = { $ne: null };
      } else if (status === 'expired') {
        query.acceptedAt = null;
        query.cancelledAt = null;
        query.expiresAt = { $lte: new Date() };
      } else if (status === 'cancelled') {
        query.cancelledAt = { $ne: null };
      }

      const { Invite } = await import('../models');
      
      const [invites, total] = await Promise.all([
        Invite.find(query)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limitNum)
          .populate('createdBy', 'name email'),
        Invite.countDocuments(query),
      ]);

      res.json({
        success: true,
        ...createPaginatedResponse(invites, { page: pageNum, limit: limitNum, total }),
      });
    } catch (error) {
      next(error);
    }
  }
}
