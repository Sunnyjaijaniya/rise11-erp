# RAISE 11 ERP — Construction Material Trading & Logistics

A production-ready, multi-company ERP system built for **RAISE 11** using **React + TypeScript + Tailwind CSS**, **Node.js + Express + TypeScript**, **PostgreSQL**, and **Prisma ORM**.

## Key Features
- **Multi-Company, Branch & Financial Year Isolation**: Strict `companyId`, `branchId`, and `financialYearId` scoping enforced on every API request, with live company switching and Super-Admin controls.
- **Role-Based Access Control (RBAC)**: Granular module permissions (`po:create`, `po:approve`, `grn:verify`, `accounting:write`, `transfers:approve`, `admin:manage`, etc.) enforced on the backend.
- **Two Core Trading & Logistics Workflows**:
  1. **Company-Direct Crusher Purchase (`DIRECT_CRUSHER`)**: Purchase from crushers, hire external transporters via Logistics Planner & Vehicle Planning, and deliver directly to buyer sites or yards.
  2. **Transporter-Sourced Purchase (`TRANSPORTER_SOURCED`)**: Transporter procures from crusher and supplies Raise 11, which bills the buyer.
- **GRN & Weighbridge Reconciliation**: Supports Material & Service GRNs, Unverified -> Verified workflow, weighbridge Gross/Tare/Net, automatic shortage/excess & deduction calculation, and atomic posting to `StockLedger`, `LedgerEntry`, and `Reconciliation`.
- **Accounting, Follow-Ups & Inter-Company Transfers**: Party aging (0-30, 31-60, 61-90, 90+ days), transaction-safe payments/receipts with TDS, payment follow-up tracking, and dual-company stock/funds transfers.
- **PDF & Excel Exports**: PDFs for POs, SOs, and GRNs (`pdfkit`), plus `.xlsx` exports for Party Ledger, GRN Register, and Stock Ledger (`exceljs`).
- **Defaults**: INR (`₹`) currency and `Asia/Kolkata` timezone.

## Quick Start (Local Development)

### 1. Start PostgreSQL
Using Docker:
```bash
docker compose up -d postgres
```
Or point `backend/.env` `DATABASE_URL` to your PostgreSQL 16 instance.

### 2. Setup & Run Backend
```bash
cd backend
cp .env.example .env
npm install
npx prisma migrate deploy
npm run prisma:seed
npm run dev
```
Backend runs on `http://localhost:4000`.

### 3. Setup & Run Frontend
```bash
cd frontend
npm install
npm run dev
```
Frontend runs on `http://localhost:5173` (proxying `/api` and `/uploads` to port `4000`).

### 4. Seeded Login Credentials
- **Super Admin**: `admin@rise11.in` / `Admin@123`
- **Operations Manager**: `ops@rise11.in` / `Ops@123`
- **Accounts Executive**: `accounts@rise11.in` / `Acc@123`

### 5. Run Tests
```bash
cd backend
npm test
```
