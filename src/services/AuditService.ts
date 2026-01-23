import { AuditLog, IAuditLog } from '../models';
import { AuditAction } from '../types/enums';
import mongoose from 'mongoose';

interface CreateAuditLogParams {
  action: AuditAction;
  userId?: string;
  targetId?: string;
  targetType?: string;
  details?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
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

  static async getByUser(
    userId: string,
    page: number = 1,
    limit: number = 20
  ): Promise<{ logs: IAuditLog[]; total: number }> {
    const skip = (page - 1) * limit;
    
    const [logs, total] = await Promise.all([
      AuditLog.find({ userId: new mongoose.Types.ObjectId(userId) })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      AuditLog.countDocuments({ userId: new mongoose.Types.ObjectId(userId) }),
    ]);

    return { logs, total };
  }

  static async getRecent(limit: number = 50): Promise<IAuditLog[]> {
    return AuditLog.find()
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('userId', 'name email');
  }
}
