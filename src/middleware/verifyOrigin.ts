import { Request, Response, NextFunction } from 'express';
import { config } from '../config';
import { AppError } from '../utils';

/**
 * CSRF protection for routes that read or set the refresh cookie.
 * Browsers always send Origin on cross-site POST requests.
 */
const checkOrigin =
  (originRequired: boolean) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    const origin = req.get('Origin');
    const trusted = origin ? config.allowedOrigins.includes(origin) : !originRequired;
    next(trusted ? undefined : AppError.forbidden('Untrusted request origin'));
  };

/** For routes authenticated by the cookie: Origin must be present and trusted. */
export const requireTrustedOrigin = checkOrigin(true);

/** For login and registration: non-browser clients without Origin are allowed. */
export const rejectUntrustedOrigin = checkOrigin(false);
