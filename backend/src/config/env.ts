import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

process.env.TZ = process.env.TZ || 'Asia/Kolkata';

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  tz: process.env.TZ || 'Asia/Kolkata',
  databaseUrl: process.env.DATABASE_URL || '',
  jwtSecret: process.env.JWT_SECRET || 'rise11-dev-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  uploadDir: path.resolve(process.cwd(), process.env.UPLOAD_DIR || './uploads'),
  maxFileSizeMb: Number(process.env.MAX_FILE_SIZE_MB || 10),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
};
