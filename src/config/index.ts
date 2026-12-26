import dotenv from 'dotenv';

dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';

const jwtSecret = (name: string, developmentDefault: string): string => {
  const value = process.env[name];
  if (!value && isProduction) {
    throw new Error(`${name} must be set in production`);
  }
  return value || developmentDefault;
};

const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';

export const config = {
  port: parseInt(process.env.PORT || '5000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  
  mongodb: {
    uri: process.env.MONGODB_URI || 'mongodb://localhost:27017/rbac_admin_system',
  },
  
  jwt: {
    secret: jwtSecret('JWT_SECRET', 'development-access-secret'),
    expiresIn: process.env.JWT_EXPIRES_IN || '1h',
    refreshSecret: jwtSecret('JWT_REFRESH_SECRET', 'development-refresh-secret'),
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },
  
  invite: {
    expiryHours: parseInt(process.env.INVITE_EXPIRY_HOURS || '48', 10),
  },
  
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000', 10),
    maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100', 10),
  },
  
  frontendUrl,

  allowedOrigins: [
    frontendUrl,
    'https://rbac-client-xi.vercel.app',
    ...(isProduction ? [] : ['http://localhost:3000', 'http://localhost:5173']),
  ],
};
