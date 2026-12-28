import { Router } from 'express';
import { AuditController } from '../controllers';
import { authenticate, getAuditLogsQueryValidator, isAdmin, validate } from '../middleware';

const router: Router = Router();

// GET /audit-logs (Admin only, paginated)
router.get(
  '/',
  authenticate,
  isAdmin,
  getAuditLogsQueryValidator,
  validate,
  AuditController.getAuditLogs
);

export default router;
