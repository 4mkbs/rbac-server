import { body, param, query, ValidationChain } from 'express-validator';
import { AccessLevel, AuditAction, UserRole, UserStatus } from '../types/enums';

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
    .toLowerCase(),
  body('password')
    .notEmpty()
    .withMessage('Password is required'),
];

export const inviteValidator: ValidationChain[] = [
  body('email')
    .trim()
    .isEmail()
    .withMessage('Please provide a valid email')
    .toLowerCase(),
  body('role')
    .isIn(Object.values(UserRole))
    .withMessage(`Role must be one of: ${Object.values(UserRole).join(', ')}`),
];

const newAccountValidator: ValidationChain[] = [
  body('name')
    .isString()
    .withMessage('Name is required')
    .bail()
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Name must be between 2 and 100 characters'),
  body('password')
    .isString()
    .withMessage('Password is required')
    .bail()
    // bcrypt ignores everything after 72 bytes
    .custom((value: string) => Buffer.byteLength(value) <= 72)
    .withMessage('Password is too long')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/)
    .withMessage('Password must contain at least one uppercase letter, one lowercase letter, and one number'),
];

export const registerValidator: ValidationChain[] = [
  body('organizationName')
    .isString()
    .withMessage('Organization name is required')
    .bail()
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Organization name must be between 2 and 100 characters'),
  body('email')
    .trim()
    .isEmail()
    .withMessage('Please provide a valid email')
    .toLowerCase(),
  ...newAccountValidator,
];

export const registerViaInviteValidator: ValidationChain[] = [
  body('token')
    .notEmpty()
    .withMessage('Invite token is required')
    .isUUID()
    .withMessage('Invalid invite token format'),
  ...newAccountValidator,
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

// Access map validators
export const idValidator: ValidationChain[] = [
  param('id').isMongoId().withMessage('Invalid ID'),
];

const text = (field: string, label: string, max: number): ValidationChain =>
  body(field)
    .isString()
    .withMessage(`${label} is required`)
    .bail()
    .trim()
    .isLength({ min: 1, max })
    .withMessage(`${label} must be between 1 and ${max} characters`);

/** A calendar day without a time zone, or null. */
const day = (field: string, label: string): ValidationChain =>
  body(field)
    .optional({ values: 'null' })
    .isDate({ format: 'YYYY-MM-DD', strictMode: true })
    .withMessage(`${label} must be a date like 2026-12-31`);

export const personValidator: ValidationChain[] = [
  text('name', 'Name', 100),
  body('email')
    .optional({ values: 'null' })
    .isString()
    .bail()
    .trim()
    .isEmail()
    .withMessage('Please provide a valid email')
    .toLowerCase(),
  body('jobTitle')
    .optional({ values: 'null' })
    .isString()
    .bail()
    .trim()
    .isLength({ max: 100 })
    .withMessage('Job title cannot exceed 100 characters'),
  day('lastDay', 'Last day'),
];

export const appValidator: ValidationChain[] = [text('name', 'App name', 60)];

export const grantValidator: ValidationChain[] = [
  body('personId').isMongoId().withMessage('Choose a person'),
  body('appId').isMongoId().withMessage('Choose an app'),
  body('level')
    .isIn(Object.values(AccessLevel))
    .withMessage(`Level must be one of: ${Object.values(AccessLevel).join(', ')}`),
  day('endsOn', 'End date'),
];

export const importValidator: ValidationChain[] = [
  body('csv')
    .isString()
    .withMessage('Choose a CSV file')
    .bail()
    .isLength({ min: 1, max: 200_000 })
    .withMessage('The file is empty or larger than 200 KB'),
  body('apply').isBoolean({ strict: true }).withMessage('apply must be true or false'),
];
