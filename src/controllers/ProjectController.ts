import { Response, NextFunction } from 'express';
import { Project } from '../models';
import { AuthenticatedRequest } from '../types';
import { ProjectStatus, UserRole, AuditAction } from '../types/enums';
import { AppError, createPaginatedResponse, escapeRegex } from '../utils';
import { AuditService } from '../services';
import mongoose from 'mongoose';

interface GetProjectsQuery {
  page?: string;
  limit?: string;
  search?: string;
  status?: ProjectStatus;
  includeDeleted?: boolean;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export class ProjectController {
  // POST /projects (All authenticated users)
  static async createProject(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { name, description } = req.body;

      const project = new Project({
        name,
        description,
        createdBy: new mongoose.Types.ObjectId(req.user!.userId),
      });

      await project.save();

      // Log audit
      await AuditService.log({
        action: AuditAction.PROJECT_CREATED,
        userId: req.user!.userId,
        targetId: project._id.toString(),
        targetType: 'Project',
        details: { name },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
      });

      res.status(201).json({
        success: true,
        message: 'Project created successfully',
        data: project,
      });
    } catch (error) {
      next(error);
    }
  }

  // GET /projects (All authenticated users)
  static async getProjects(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const {
        page = '1',
        limit = '10',
        search,
        status,
        includeDeleted = false,
        sortBy = 'createdAt',
        sortOrder = 'desc',
      } = req.query as unknown as GetProjectsQuery;

      const pageNum = parseInt(page, 10);
      const limitNum = parseInt(limit, 10);
      const skip = (pageNum - 1) * limitNum;

      // Build query
      const query: any = {};

      // Only admins can see deleted projects
      if (includeDeleted && req.user!.role === UserRole.ADMIN) {
        // Show all including deleted
      } else {
        query.isDeleted = false;
      }

      if (search) {
        const pattern = escapeRegex(search);
        query.$or = [
          { name: { $regex: pattern, $options: 'i' } },
          { description: { $regex: pattern, $options: 'i' } },
        ];
      }

      if (status && status !== ProjectStatus.DELETED) {
        query.status = status;
      }

      // Build sort
      const sort: any = {};
      sort[sortBy] = sortOrder === 'asc' ? 1 : -1;

      // Execute query
      const [projects, total] = await Promise.all([
        Project.find(query)
          .sort(sort)
          .skip(skip)
          .limit(limitNum)
          .populate('createdBy', 'name email'),
        Project.countDocuments(query),
      ]);

      res.json({
        success: true,
        ...createPaginatedResponse(projects, { page: pageNum, limit: limitNum, total }),
      });
    } catch (error) {
      next(error);
    }
  }

  // GET /projects/:id
  static async getProjectById(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { id } = req.params;

      const project = await Project.findById(id).populate('createdBy', 'name email');

      if (!project) {
        throw AppError.notFound('Project not found');
      }

      // Non-admins can't see deleted projects
      if (project.isDeleted && req.user!.role !== UserRole.ADMIN) {
        throw AppError.notFound('Project not found');
      }

      res.json({
        success: true,
        data: project,
      });
    } catch (error) {
      next(error);
    }
  }

  // PATCH /projects/:id (Manager and above)
  static async updateProject(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { id } = req.params;
      const { name, description, status } = req.body;

      const project = await Project.findById(id);

      if (!project) {
        throw AppError.notFound('Project not found');
      }

      if (project.isDeleted) {
        throw AppError.badRequest('Cannot update a deleted project');
      }

      // Update fields
      const updates: any = {};
      if (name !== undefined) updates.name = name;
      if (description !== undefined) updates.description = description;
      if (status !== undefined) updates.status = status;

      const updatedProject = await Project.findByIdAndUpdate(
        id,
        { $set: updates },
        { new: true, runValidators: true }
      ).populate('createdBy', 'name email');

      // Log audit
      await AuditService.log({
        action: AuditAction.PROJECT_UPDATED,
        userId: req.user!.userId,
        targetId: project._id.toString(),
        targetType: 'Project',
        details: updates,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
      });

      res.json({
        success: true,
        message: 'Project updated successfully',
        data: updatedProject,
      });
    } catch (error) {
      next(error);
    }
  }

  // DELETE /projects/:id (Admin only, soft delete)
  static async deleteProject(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { id } = req.params;

      const project = await Project.findById(id);

      if (!project) {
        throw AppError.notFound('Project not found');
      }

      if (project.isDeleted) {
        throw AppError.badRequest('Project is already deleted');
      }

      // Soft delete
      project.isDeleted = true;
      project.status = ProjectStatus.DELETED;
      await project.save();

      // Log audit
      await AuditService.log({
        action: AuditAction.PROJECT_DELETED,
        userId: req.user!.userId,
        targetId: project._id.toString(),
        targetType: 'Project',
        details: { name: project.name },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
      });

      res.json({
        success: true,
        message: 'Project deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  // PATCH /projects/:id/restore (Admin only)
  static async restoreProject(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { id } = req.params;

      const project = await Project.findById(id);

      if (!project) {
        throw AppError.notFound('Project not found');
      }

      if (!project.isDeleted) {
        throw AppError.badRequest('Project is not deleted');
      }

      // Restore
      project.isDeleted = false;
      project.status = ProjectStatus.ACTIVE;
      await project.save();

      // Log audit
      await AuditService.log({
        action: AuditAction.PROJECT_UPDATED,
        userId: req.user!.userId,
        targetId: project._id.toString(),
        targetType: 'Project',
        details: { action: 'restored' },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
      });

      res.json({
        success: true,
        message: 'Project restored successfully',
        data: project,
      });
    } catch (error) {
      next(error);
    }
  }
}
