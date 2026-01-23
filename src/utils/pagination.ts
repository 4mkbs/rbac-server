import { PaginatedResponse } from '../types';

export interface PaginationOptions {
  page: number;
  limit: number;
  total: number;
}

export const getPaginationMeta = (options: PaginationOptions) => {
  const { page, limit, total } = options;
  const totalPages = Math.ceil(total / limit);
  
  return {
    total,
    page,
    limit,
    totalPages,
    hasNext: page < totalPages,
    hasPrev: page > 1,
  };
};

export const createPaginatedResponse = <T>(
  data: T[],
  options: PaginationOptions
): PaginatedResponse<T> => {
  return {
    data,
    pagination: getPaginationMeta(options),
  };
};
