import { CookieOptions, Response } from 'express';
import { config } from '../config';

export const REFRESH_COOKIE = 'refreshToken';

const baseOptions = (): CookieOptions => ({
  httpOnly: true,
  secure: config.nodeEnv === 'production',
  sameSite: 'lax',
  path: '/api/auth',
});

export const setRefreshCookie = (res: Response, token: string, expires: Date): void => {
  res.cookie(REFRESH_COOKIE, token, { ...baseOptions(), expires });
};

export const clearRefreshCookie = (res: Response): void => {
  res.clearCookie(REFRESH_COOKIE, baseOptions());
};
