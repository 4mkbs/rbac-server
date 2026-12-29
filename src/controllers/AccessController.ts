import { NextFunction, Response } from 'express';
import { AccessService } from '../services';
import { Actor } from '../services/AccessService';
import { AuthenticatedRequest } from '../types';
import { UserRole } from '../types/enums';

const actorOf = (req: AuthenticatedRequest): Actor => ({
  organizationId: req.user!.organizationId,
  userId: req.user!.userId,
  ipAddress: req.ip,
  userAgent: req.get('User-Agent'),
});

const respond =
  (work: (req: AuthenticatedRequest) => Promise<unknown>, status = 200) =>
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await work(req);
      res.status(status).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  };

export const AccessController = {
  // Members see only the row with their own email address
  getMap: respond((req) => {
    const { organizationId, role, email } = req.user!;
    return AccessService.map(organizationId, role === UserRole.MEMBER ? email : undefined);
  }),
  addPerson: respond((req) => AccessService.addPerson(actorOf(req), req.body), 201),
  updatePerson: respond((req) => AccessService.updatePerson(actorOf(req), req.params.id, req.body)),
  deletePerson: respond((req) => AccessService.deletePerson(actorOf(req), req.params.id)),
  addApp: respond((req) => AccessService.addApp(actorOf(req), req.body.name), 201),
  renameApp: respond((req) => AccessService.renameApp(actorOf(req), req.params.id, req.body.name)),
  deleteApp: respond((req) => AccessService.deleteApp(actorOf(req), req.params.id)),
  setGrant: respond((req) => AccessService.setGrant(actorOf(req), req.body)),
  removeGrant: respond((req) => AccessService.removeGrant(actorOf(req), req.params.id)),
  importCsv: respond((req) => AccessService.importCsv(actorOf(req), req.body.csv, req.body.apply)),
};
