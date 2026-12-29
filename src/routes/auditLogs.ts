import { Router } from 'express';
import { AuditController } from '../controllers';
import { authenticate, getAuditLogsQueryValidator, isOwner, validate } from '../middleware';

const router: Router = Router();

// GET /audit-logs (Owner only, paginated)
router.get(
  '/',
  authenticate,
  isOwner,
  getAuditLogsQueryValidator,
  validate,
  AuditController.getAuditLogs
);

export default router;
