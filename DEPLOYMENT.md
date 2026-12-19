# RAISE 11 ERP — Production Deployment Guide

## 1. Environment Variables (`backend/.env`)
Ensure the following are set in production:
- `NODE_ENV=production`
- `TZ=Asia/Kolkata`
- `PORT=4000`
- `DATABASE_URL="postgresql://<user>:<password>@<host>:5432/rise11_erp?schema=public"`
- `JWT_SECRET="<64+ random hex characters>"`
- `JWT_EXPIRES_IN="12h"`
- `UPLOAD_DIR="/var/data/rise11-uploads"`
- `MAX_FILE_SIZE_MB=10`
- `CORS_ORIGIN="https://erp.rise11.in"`

## 2. Database Migration & Seeding
Run Prisma migrations against the production PostgreSQL database:
```bash
cd backend
npx prisma migrate deploy
npx prisma generate
```
To seed initial roles, permissions, and the primary company:
```bash
npm run prisma:seed
```
> **Security Note**: Immediately change the default seeded passwords after first login.

## 3. Build Backend & Frontend
```bash
# Backend
cd backend
npm ci
npm run build
npm start

# Frontend
cd ../frontend
npm ci
npm run build
```
Serve `frontend/dist/` via Nginx/Caddy/Cloudflare and proxy `/api/*` and `/uploads/*` to the Node.js backend (`http://127.0.0.1:4000`).

## 4. Health Check & Monitoring
- Health endpoint: `GET /api/health`
- Persist `UPLOAD_DIR` on a backed-up volume alongside daily `pg_dump` backups of PostgreSQL.
