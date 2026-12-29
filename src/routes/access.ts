import { Router } from 'express';
import { AccessController } from '../controllers';
import {
  appValidator,
  authenticate,
  grantValidator,
  idValidator,
  importValidator,
  personValidator,
  requireAtLeast,
  validate,
} from '../middleware';
import { UserRole } from '../types/enums';

const router: Router = Router();

router.use(authenticate);

// Everyone. Members get only their own access.
router.get('/', AccessController.getMap);

// Everything that changes the map needs a manager or an owner
router.use(requireAtLeast(UserRole.MANAGER));

router.post('/people', personValidator, validate, AccessController.addPerson);
router.put('/people/:id', idValidator, personValidator, validate, AccessController.updatePerson);
router.delete('/people/:id', idValidator, validate, AccessController.deletePerson);

router.post('/apps', appValidator, validate, AccessController.addApp);
router.put('/apps/:id', idValidator, appValidator, validate, AccessController.renameApp);
router.delete('/apps/:id', idValidator, validate, AccessController.deleteApp);

router.put('/grants', grantValidator, validate, AccessController.setGrant);
router.delete('/grants/:id', idValidator, validate, AccessController.removeGrant);

router.post('/import', importValidator, validate, AccessController.importCsv);

export default router;
