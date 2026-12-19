import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import path from 'path';
import fs from 'fs';
import { rateLimit } from 'express-rate-limit';
import { env } from './config/env';
import { errorHandler } from './middleware/errorHandler';
import authRoutes from './routes/auth.routes';
import adminRoutes from './routes/admin.routes';
import mastersRoutes from './routes/masters.routes';
import purchaseOrdersRoutes from './routes/purchaseOrders.routes';
import salesOrdersRoutes from './routes/salesOrders.routes';
import logisticsRoutes from './routes/logistics.routes';
import grnsRoutes from './routes/grns.routes';
import accountingRoutes from './routes/accounting.routes';
import transfersRoutes from './routes/transfers.routes';
import reportsRoutes from './routes/reports.routes';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigin,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));
  if (env.nodeEnv !== 'test') {
    app.use(morgan('dev'));
    app.use('/api/auth/login', rateLimit({ windowMs: 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false }));
    app.use('/api', rateLimit({ windowMs: 60 * 1000, max: 500, standardHeaders: true, legacyHeaders: false }));
  }

  app.use('/uploads', express.static(env.uploadDir));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'RAISE 11 ERP API',
      timezone: env.tz,
      currency: 'INR',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/masters', mastersRoutes);
  app.use('/api/purchase-orders', purchaseOrdersRoutes);
  app.use('/api/sales-orders', salesOrdersRoutes);
  app.use('/api/logistics', logisticsRoutes);
  app.use('/api/grns', grnsRoutes);
  app.use('/api/accounting', accountingRoutes);
  app.use('/api/transfers', transfersRoutes);
  app.use('/api/reports', reportsRoutes);

  // Serve built React frontend in production (for single-service Render deployment)
  const frontendDist = path.resolve(process.cwd(), '../frontend/dist');
  if (env.nodeEnv === 'production' && fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
        next();
        return;
      }
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
