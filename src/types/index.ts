import { Request } from 'express';
import { UserRole } from './enums';

export interface JwtPayload {
  userId: string;
  email: string;
  role: UserRole;
  tokenVersion: number;
  sessionId: string;
}

export interface RefreshTokenPayload {
  userId: string;
  tokenVersion: number;
  sessionId: string;
  tokenId: string;
}

export interface AuthenticatedRequest extends Request {
  user?: JwtPayload & { organizationId: string };
}

export interface PaginationQuery {
  page?: number;
  limit?: number;
  search?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}

export interface ApiResponse<T = any> {
  success: boolean;
  message?: string;
  data?: T;
  errors?: any[];
}
