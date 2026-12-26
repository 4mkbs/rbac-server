import jwt, { SignOptions } from 'jsonwebtoken';
import { config } from '../config';
import { JwtPayload, RefreshTokenPayload } from '../types';

export const generateAccessToken = (payload: JwtPayload): string => {
  const options: SignOptions = {
    expiresIn: config.jwt.expiresIn as jwt.SignOptions['expiresIn'],
  };
  return jwt.sign(payload, config.jwt.secret, options);
};

export const generateRefreshToken = (payload: RefreshTokenPayload): string => {
  const options: SignOptions = {
    expiresIn: config.jwt.refreshExpiresIn as jwt.SignOptions['expiresIn'],
  };
  return jwt.sign(payload, config.jwt.refreshSecret, options);
};

export const verifyAccessToken = (token: string): JwtPayload => {
  return jwt.verify(token, config.jwt.secret) as JwtPayload;
};

export const verifyRefreshToken = (
  token: string
): RefreshTokenPayload & { exp: number } => {
  return jwt.verify(token, config.jwt.refreshSecret) as RefreshTokenPayload & {
    exp: number;
  };
};
