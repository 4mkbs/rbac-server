import rateLimit from 'express-rate-limit';
import { config } from '../config';

const skipInTests = (): boolean => config.nodeEnv === 'test';

export const generalLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs, // 15 minutes
  max: config.rateLimit.maxRequests, // 600 requests per window
  message: {
    success: false,
    message: 'Too many requests, please try again later',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // 10 login attempts
  message: {
    success: false,
    message: 'Too many login attempts, please try again after 15 minutes',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
});

export const inviteLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 20, // 20 invites per hour
  message: {
    success: false,
    message: 'Too many invite requests, please try again later',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
});
