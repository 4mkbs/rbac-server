import { Router } from 'express';
import { ProjectController } from '../controllers';
import {
  authenticate,
  isAdmin,
  requireAtLeast,
  validate,
  createProjectValidator,
  updateProjectValidator,
  projectIdValidator,
  getProjectsQueryValidator,
} from '../middleware';
import { UserRole } from '../types/enums';

const router: Router = Router();

// All routes require authentication
router.use(authenticate);

// POST /projects (All authenticated users can create)
router.post(
  '/',
  createProjectValidator,
  validate,
  ProjectController.createProject
);

// GET /projects (All authenticated users)
router.get(
  '/',
  getProjectsQueryValidator,
  validate,
  ProjectController.getProjects
);

// GET /projects/:id
router.get(
  '/:id',
  projectIdValidator,
  validate,
  ProjectController.getProjectById
);

// PATCH /projects/:id (Manager and above)
router.patch(
  '/:id',
  requireAtLeast(UserRole.MANAGER),
  updateProjectValidator,
  validate,
  ProjectController.updateProject
);

// DELETE /projects/:id (Admin only, soft delete)
router.delete(
  '/:id',
  isAdmin,
  projectIdValidator,
  validate,
  ProjectController.deleteProject
);

// PATCH /projects/:id/restore (Admin only)
router.patch(
  '/:id/restore',
  isAdmin,
  projectIdValidator,
  validate,
  ProjectController.restoreProject
);

export default router;
