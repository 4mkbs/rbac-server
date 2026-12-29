import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from '../types';
import { AuditLogFilter, AuditService } from '../services';
import { createPaginatedResponse } from '../utils';

export class AuditController {
  // GET /audit-logs (Admin only, paginated)
  static async getAuditLogs(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { page = '1', limit = '20', action, user, from, to } = req.query as Record<
        string,
        string | undefined
      >;
      const pageNum = parseInt(page, 10);
      const limitNum = parseInt(limit, 10);

      const { logs, total } = await AuditService.list(
        req.user!.organizationId,
        {
          action: action as AuditLogFilter['action'],
          user,
          from: from ? new Date(from) : undefined,
          to: to ? new Date(to) : undefined,
        },
        pageNum,
        limitNum
      );

      res.json({
        success: true,
        ...createPaginatedResponse(logs, { page: pageNum, limit: limitNum, total }),
      });
    } catch (error) {
      next(error);
    }
  }
}
