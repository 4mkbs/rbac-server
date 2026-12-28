import { body, param, query, ValidationChain } from 'express-validator';
import { AuditAction, UserRole, UserStatus, ProjectStatus } from '../types/enums';

// Shared by every list route
const paginationValidator: ValidationChain[] = [
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer')
    .toInt(),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Limit must be between 1 and 100')
    .toInt(),
];

const sortValidator = (fields: string[]): ValidationChain[] => [
  query('sortBy')
    .optional()
    .isIn(fields)
    .withMessage(`sortBy must be one of: ${fields.join(', ')}`),
  query('sortOrder')
    .optional()
    .isIn(['asc', 'desc'])
    .withMessage('sortOrder must be asc or desc'),
];

// Auth Validators
export const loginValidator: ValidationChain[] = [
  body('email')
    .trim()
    .isEmail()
    .withMessage('Please provide a valid email')
    .normalizeEmail(),
  body('password')
    .notEmpty()
    .withMessage('Password is required'),
];

export const inviteValidator: ValidationChain[] = [
  body('email')
    .trim()
    .isEmail()
    .withMessage('Please provide a valid email')
    .normalizeEmail(),
  body('role')
    .isIn(Object.values(UserRole))
    .withMessage(`Role must be one of: ${Object.values(UserRole).join(', ')}`),
];

export const registerViaInviteValidator: ValidationChain[] = [
  body('token')
    .notEmpty()
    .withMessage('Invite token is required')
    .isUUID()
    .withMessage('Invalid invite token format'),
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Name is required')
    .isLength({ min: 2, max: 100 })
    .withMessage('Name must be between 2 and 100 characters'),
  body('password')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/)
    .withMessage('Password must contain at least one uppercase letter, one lowercase letter, and one number'),
];

export const inviteIdValidator: ValidationChain[] = [
  param('id')
    .isMongoId()
    .withMessage('Invalid invite ID'),
];

export const sessionIdValidator: ValidationChain[] = [
  param('id')
    .isMongoId()
    .withMessage('Invalid session ID'),
];

// User Validators
export const userIdValidator: ValidationChain[] = [
  param('id')
    .isMongoId()
    .withMessage('Invalid user ID'),
];

export const updateUserRoleValidator: ValidationChain[] = [
  ...userIdValidator,
  body('role')
    .isIn(Object.values(UserRole))
    .withMessage(`Role must be one of: ${Object.values(UserRole).join(', ')}`),
];

export const updateUserStatusValidator: ValidationChain[] = [
  ...userIdValidator,
  body('status')
    .isIn(Object.values(UserStatus))
    .withMessage(`Status must be one of: ${Object.values(UserStatus).join(', ')}`),
];

export const getUsersQueryValidator: ValidationChain[] = [
  ...sortValidator(['name', 'email', 'role', 'status', 'createdAt']),
  ...paginationValidator,
  query('search')
    .optional()
    .trim()
    .isLength({ max: 100 })
    .withMessage('Search query too long'),
  query('role')
    .optional()
    .isIn(Object.values(UserRole))
    .withMessage(`Role must be one of: ${Object.values(UserRole).join(', ')}`),
  query('status')
    .optional()
    .isIn(Object.values(UserStatus))
    .withMessage(`Status must be one of: ${Object.values(UserStatus).join(', ')}`),
];

export const getInvitesQueryValidator: ValidationChain[] = [
  ...paginationValidator,
  query('status')
    .optional()
    .isIn(['pending', 'accepted', 'expired', 'cancelled'])
    .withMessage('Status must be one of: pending, accepted, expired, cancelled'),
];

export const getAuditLogsQueryValidator: ValidationChain[] = [
  ...paginationValidator,
  query('action')
    .optional()
    .isIn(Object.values(AuditAction))
    .withMessage('Unknown action'),
  query('user')
    .optional()
    .isString()
    .withMessage('User must be text')
    .bail()
    .trim()
    .isLength({ max: 100 })
    .withMessage('User search too long'),
  ...['from', 'to'].map((field) =>
    query(field)
      .optional()
      .isISO8601({ strict: true })
      .withMessage(`${field} must be an ISO 8601 date`)
  ),
];

// Project Validators
export const createProjectValidator: ValidationChain[] = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Project name is required')
    .isLength({ min: 2, max: 200 })
    .withMessage('Project name must be between 2 and 200 characters'),
  body('description')
    .optional()
    .trim()
    .isLength({ max: 2000 })
    .withMessage('Description cannot exceed 2000 characters'),
];

export const updateProjectValidator: ValidationChain[] = [
  param('id')
    .isMongoId()
    .withMessage('Invalid project ID'),
  body('name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 200 })
    .withMessage('Project name must be between 2 and 200 characters'),
  body('description')
    .optional()
    .trim()
    .isLength({ max: 2000 })
    .withMessage('Description cannot exceed 2000 characters'),
  body('status')
    .optional()
    .isIn([ProjectStatus.ACTIVE, ProjectStatus.ARCHIVED])
    .withMessage(`Status must be one of: ${ProjectStatus.ACTIVE}, ${ProjectStatus.ARCHIVED}`),
];

export const projectIdValidator: ValidationChain[] = [
  param('id')
    .isMongoId()
    .withMessage('Invalid project ID'),
];

export const getProjectsQueryValidator: ValidationChain[] = [
  ...sortValidator(['name', 'status', 'createdAt', 'updatedAt']),
  ...paginationValidator,
  query('search')
    .optional()
    .trim()
    .isLength({ max: 100 })
    .withMessage('Search query too long'),
  query('status')
    .optional()
    .isIn([ProjectStatus.ACTIVE, ProjectStatus.ARCHIVED])
    .withMessage(`Status must be one of: ${ProjectStatus.ACTIVE}, ${ProjectStatus.ARCHIVED}`),
  query('includeDeleted')
    .optional()
    .isBoolean()
    .withMessage('includeDeleted must be a boolean')
    .toBoolean(),
];
