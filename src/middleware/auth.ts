import { Request, Response, NextFunction } from 'express';
import { AppError, verifyAccessToken } from '../utils';
import { AuthenticatedRequest, JwtPayload } from '../types';
import { User } from '../models';
import { UserStatus } from '../types/enums';
import { TokenService } from '../services';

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
    
    // Tokens issued before sessions were tracked carry no session id
    if (!decoded.sessionId) {
      throw AppError.unauthorized('Token has been revoked');
    }

    // Check if user still exists and is active
    const [user, sessionIsActive] = await Promise.all([
      User.findById(decoded.userId),
      TokenService.isActive(decoded.sessionId),
    ]);
    
    if (!user) {
      throw AppError.unauthorized('User no longer exists');
    }
    
    if (user.status === UserStatus.INACTIVE) {
      throw AppError.forbidden('Your account has been deactivated');
    }
    
    // Ending a session or deactivating the account also ends access tokens
    // that were already issued
    if (!sessionIsActive || user.tokenVersion !== decoded.tokenVersion) {
      throw AppError.unauthorized('Token has been revoked');
    }

    // Use the stored role so a role change applies immediately
    req.user = {
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
      organizationId: user.organizationId.toString(),
      tokenVersion: user.tokenVersion,
      sessionId: decoded.sessionId,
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
