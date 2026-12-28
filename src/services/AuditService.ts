import mongoose, { FilterQuery } from 'mongoose';
import { AuditLog, IAuditLog, User } from '../models';
import { AuditAction } from '../types/enums';
import { escapeRegex } from '../utils';

interface CreateAuditLogParams {
  action: AuditAction;
  userId?: string;
  targetId?: string;
  targetType?: string;
  details?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
}

export interface AuditLogFilter {
  action?: AuditAction;
  /** Part of the name or email of the person who acted. */
  user?: string;
  from?: Date;
  /** Exclusive. */
  to?: Date;
}

export class AuditService {
  static async log(params: CreateAuditLogParams): Promise<IAuditLog> {
    const auditLog = new AuditLog({
      action: params.action,
      userId: params.userId ? new mongoose.Types.ObjectId(params.userId) : undefined,
      targetId: params.targetId ? new mongoose.Types.ObjectId(params.targetId) : undefined,
      targetType: params.targetType,
      details: params.details,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });

    return auditLog.save();
  }

  static async list(
    filter: AuditLogFilter,
    page: number,
    limit: number
  ): Promise<{ logs: IAuditLog[]; total: number }> {
    const query: FilterQuery<IAuditLog> = {};

    if (filter.action) {
      query.action = filter.action;
    }
    if (filter.user) {
      const pattern = { $regex: escapeRegex(filter.user), $options: 'i' };
      query.userId = {
        $in: await User.find({ $or: [{ name: pattern }, { email: pattern }] }).distinct('_id'),
      };
    }
    if (filter.from || filter.to) {
      query.createdAt = {
        ...(filter.from && { $gte: filter.from }),
        ...(filter.to && { $lt: filter.to }),
      };
    }

    const [logs, total] = await Promise.all([
      AuditLog.find(query)
        // _id breaks ties so no entry repeats or disappears between pages
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('userId', 'name email'),
      AuditLog.countDocuments(query),
    ]);

    return { logs, total };
  }
}
