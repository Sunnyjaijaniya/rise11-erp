import { describe, expect, it, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { prisma } from '../src/config/prisma';
import { parsePagination } from '../src/utils/pagination';
import { generateDocNumber } from '../src/utils/docNumber';

const app = createApp();

describe('RAISE 11 ERP — Backend API, RBAC & Multi-Company Isolation Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('GET /api/health returns INR currency and Asia/Kolkata timezone', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.currency).toBe('INR');
    expect(res.body.timezone).toBe('Asia/Kolkata');
  });

  it('blocks unauthenticated access to protected ERP endpoints with 401', async () => {
    const endpoints = [
      '/api/purchase-orders',
      '/api/sales-orders',
      '/api/logistics/plans',
      '/api/grns',
      '/api/accounting/balances',
      '/api/transfers',
    ];
    for (const ep of endpoints) {
      const res = await request(app).get(ep);
      expect(res.status).toBe(401);
    }
  });

  it('enforces multi-company isolation: rejects access to unauthorized companyId with 403', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: 'user-ops',
      email: 'ops@rise11.in',
      name: 'Ops User',
      isSuperAdmin: false,
      isActive: true,
      defaultCompanyId: 'comp-1',
    } as any);

    vi.spyOn(prisma.userCompanyRole, 'findMany').mockResolvedValue([
      {
        companyId: 'comp-1',
        branchId: 'br-1',
        role: { code: 'OPERATIONS_MANAGER', permissions: [] },
      },
    ] as any);

    const token = jwt.sign({ sub: 'user-ops', email: 'ops@rise11.in' }, env.jwtSecret);
    const res = await request(app)
      .get('/api/purchase-orders')
      .set('Authorization', `Bearer ${token}`)
      .set('x-company-id', 'comp-2-unauthorized');

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/Access denied/i);
  });

  it('enforces granular RBAC: rejects user lacking po:approve permission with 403', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: 'user-log',
      email: 'log@rise11.in',
      name: 'Logistics Officer',
      isSuperAdmin: false,
      isActive: true,
      defaultCompanyId: 'comp-1',
    } as any);

    vi.spyOn(prisma.userCompanyRole, 'findMany').mockResolvedValue([
      {
        companyId: 'comp-1',
        branchId: 'br-1',
        role: {
          code: 'LOGISTICS_OFFICER',
          permissions: [{ permission: { code: 'po:read' } }],
        },
      },
    ] as any);

    vi.spyOn(prisma.company, 'findUnique').mockResolvedValue({ id: 'comp-1', isActive: true } as any);
    vi.spyOn(prisma.branch, 'findFirst').mockResolvedValue({ id: 'br-1', companyId: 'comp-1', isActive: true } as any);
    vi.spyOn(prisma.financialYear, 'findFirst').mockResolvedValue({ id: 'fy-1', companyId: 'comp-1', isActive: true } as any);

    const token = jwt.sign({ sub: 'user-log', email: 'log@rise11.in' }, env.jwtSecret);
    const res = await request(app)
      .patch('/api/purchase-orders/po-1/approval')
      .set('Authorization', `Bearer ${token}`)
      .set('x-company-id', 'comp-1')
      .send({ action: 'APPROVE' });

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/po:approve/);
  });

  it('rejects TRANSPORTER_SOURCED PO without transporterId with 400', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: 'user-admin',
      email: 'admin@rise11.in',
      name: 'Super Admin',
      isSuperAdmin: true,
      isActive: true,
      defaultCompanyId: 'comp-1',
    } as any);
    vi.spyOn(prisma.userCompanyRole, 'findMany').mockResolvedValue([]);
    vi.spyOn(prisma.company, 'findUnique').mockResolvedValue({ id: 'comp-1', isActive: true } as any);
    vi.spyOn(prisma.branch, 'findFirst').mockResolvedValue({ id: 'br-1', companyId: 'comp-1', isActive: true } as any);
    vi.spyOn(prisma.financialYear, 'findFirst').mockResolvedValue({ id: 'fy-1', companyId: 'comp-1', isActive: true } as any);

    const token = jwt.sign({ sub: 'user-admin', email: 'admin@rise11.in' }, env.jwtSecret);
    const res = await request(app)
      .post('/api/purchase-orders')
      .set('Authorization', `Bearer ${token}`)
      .set('x-company-id', 'comp-1')
      .send({
        procurementMode: 'TRANSPORTER_SOURCED',
        vendorId: 'v-1',
        orderDate: '2026-12-14',
        items: [{ materialId: 'm-1', unitId: 'u-1', qty: 10, rate: 500, gstPercent: 5 }],
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Transporter is required/i);
  });

  it('parses pagination & Asia/Kolkata date ranges accurately', () => {
    const req: any = {
      query: { page: '2', limit: '25', search: 'Deccan', fromDate: '2026-12-01', toDate: '2026-12-14' },
    };
    const p = parsePagination(req);
    expect(p.page).toBe(2);
    expect(p.limit).toBe(25);
    expect(p.skip).toBe(25);
    expect(p.search).toBe('Deccan');
    expect(p.fromDate?.toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(p.toDate?.toISOString()).toBe('2026-12-14T18:29:59.999Z');
  });

  it('generates unique padded document numbers per company and financial year', async () => {
    const mockTx: any = {
      company: { findUniqueOrThrow: vi.fn().mockResolvedValue({ code: 'R11' }) },
      financialYear: { findUniqueOrThrow: vi.fn().mockResolvedValue({ code: '2026-27' }) },
      documentSequence: {
        upsert: vi.fn().mockResolvedValue({ prefix: 'R11/2026-27/GRN', lastNumber: 7 }),
      },
    };
    const docNo = await generateDocNumber(mockTx, 'comp-1', 'fy-1', 'GRN');
    expect(docNo).toBe('R11/2026-27/GRN/0007');
  });
});
