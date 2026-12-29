import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils';
import { config } from '../config';

export const errorHandler = (
  err: Error | AppError,
  req: Request,
  res: Response,
  _next: NextFunction
): void => {
  // Log error for debugging
  if (config.nodeEnv === 'development') {
    console.error('Error:', err);
  }

  // Handle AppError instances
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      message: err.message,
      errors: err.errors,
      ...(config.nodeEnv === 'development' && { stack: err.stack }),
    });
    return;
  }

  // Handle Mongoose validation errors
  if (err.name === 'ValidationError') {
    const mongooseError = err as any;
    const errors = Object.values(mongooseError.errors).map(
      (e: any) => e.message
    );
    res.status(400).json({
      success: false,
      message: 'Validation Error',
      errors,
    });
    return;
  }

  // Handle Mongoose duplicate key error
  if ((err as any).code === 11000) {
    // organizationId is part of the key, but never the value that repeats
    const field =
      Object.keys((err as any).keyValue ?? {}).find((key) => key !== 'organizationId') ?? 'Value';
    res.status(409).json({
      success: false,
      message: `This ${field} already exists`,
    });
    return;
  }

  // Handle Mongoose CastError (invalid ObjectId)
  if (err.name === 'CastError') {
    res.status(400).json({
      success: false,
      message: 'Invalid ID format',
    });
    return;
  }

  // Handle JWT errors
  if (err.name === 'JsonWebTokenError') {
    res.status(401).json({
      success: false,
      message: 'Invalid token',
    });
    return;
  }

  if (err.name === 'TokenExpiredError') {
    res.status(401).json({
      success: false,
      message: 'Token has expired',
    });
    return;
  }

  // Default server error
  res.status(500).json({
    success: false,
    message: 'Internal Server Error',
    ...(config.nodeEnv === 'development' && {
      error: err.message,
      stack: err.stack,
    }),
  });
};

// Handle 404 routes
export const notFoundHandler = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  next(AppError.notFound(`Route ${req.originalUrl} not found`));
};
