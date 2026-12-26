import { Request, Response, NextFunction } from 'express';
import { AppError, verifyAccessToken } from '../utils';
import { AuthenticatedRequest, JwtPayload } from '../types';
import { User } from '../models';
import { UserStatus } from '../types/enums';

export const authenticate = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw AppError.unauthorized('Access token is required');
    }
    
    const token = authHeader.split(' ')[1];
    
    if (!token) {
      throw AppError.unauthorized('Access token is required');
    }
    
    const decoded = verifyAccessToken(token) as JwtPayload;
    
    // Check if user still exists and is active
    const user = await User.findById(decoded.userId);
    
    if (!user) {
      throw AppError.unauthorized('User no longer exists');
    }
    
    if (user.status === UserStatus.INACTIVE) {
      throw AppError.forbidden('Your account has been deactivated');
    }
    
    // Logout bumps tokenVersion, which also ends access tokens already issued
    if (user.tokenVersion !== decoded.tokenVersion) {
      throw AppError.unauthorized('Token has been revoked');
    }

    // Use the stored role so a role change applies immediately
    req.user = {
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
      tokenVersion: user.tokenVersion,
    };
    next();
  } catch (error: any) {
    if (error.name === 'JsonWebTokenError') {
      next(AppError.unauthorized('Invalid token'));
    } else if (error.name === 'TokenExpiredError') {
      next(AppError.unauthorized('Token has expired'));
    } else {
      next(error);
    }
  }
};
