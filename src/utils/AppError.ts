export class AppError extends Error {
  public readonly statusCode: number;
  public readonly isOperational: boolean;
  public readonly errors?: any[];

  constructor(
    message: string,
    statusCode: number = 500,
    isOperational: boolean = true,
    errors?: any[]
  ) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.errors = errors;

    Object.setPrototypeOf(this, AppError.prototype);
    Error.captureStackTrace(this, this.constructor);
  }

  static badRequest(message: string = 'Bad Request', errors?: any[]): AppError {
    return new AppError(message, 400, true, errors);
  }

  static unauthorized(message: string = 'Unauthorized'): AppError {
    return new AppError(message, 401, true);
  }

  static forbidden(message: string = 'Forbidden'): AppError {
    return new AppError(message, 403, true);
  }

  static notFound(message: string = 'Not Found'): AppError {
    return new AppError(message, 404, true);
  }

  static conflict(message: string = 'Conflict'): AppError {
    return new AppError(message, 409, true);
  }

  static tooManyRequests(message: string = 'Too Many Requests'): AppError {
    return new AppError(message, 429, true);
  }

  static internal(message: string = 'Internal Server Error'): AppError {
    return new AppError(message, 500, false);
  }
}
