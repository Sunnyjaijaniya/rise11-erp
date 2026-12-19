import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { prisma } from '../src/config/prisma';
import { parsePagination } from '../src/utils/pagination';
import { generateDocNumber } from '../src/utils/docNumber';

const app = createApp();

const restorers: (() => void)[] = [];
function stubDelegate(delegate: any, method: string, fn: (...args: any[]) => any) {
  const orig = delegate[method];
  delegate[method] = fn;
  restorers.push(() => {
    delegate[method] = orig;
  });
}

describe('RAISE 11 ERP — Backend API, RBAC & Multi-Company Isolation Tests', () => {
  afterEach(() => {
    while (restorers.length) {
      restorers.pop()?.();
    }
  });

  it('GET /api/health returns INR currency and Asia/Kolkata timezone', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.currency, 'INR');
    assert.equal(res.body.timezone, 'Asia/Kolkata');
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
      assert.equal(res.status, 401, `Expected 401 for ${ep}`);
    }
  });

  it('enforces multi-company isolation: rejects access to unauthorized companyId with 403', async () => {
    stubDelegate(prisma.user, 'findUnique', async () => ({
      id: 'user-ops',
      email: 'ops@rise11.in',
      name: 'Ops User',
      isSuperAdmin: false,
      isActive: true,
      defaultCompanyId: 'comp-1',
    }));

    stubDelegate(prisma.userCompanyRole, 'findMany', async () => [
      {
        companyId: 'comp-1',
        branchId: 'br-1',
        role: { code: 'OPERATIONS_MANAGER', permissions: [] },
      },
    ]);

    const token = jwt.sign({ sub: 'user-ops', email: 'ops@rise11.in' }, env.jwtSecret);
    const res = await request(app)
      .get('/api/purchase-orders')
      .set('Authorization', `Bearer ${token}`)
      .set('x-company-id', 'comp-2-unauthorized');

    assert.equal(res.status, 403);
    assert.match(res.body.error, /Access denied/i);
  });

  it('enforces granular RBAC: rejects user lacking po:approve permission with 403', async () => {
    stubDelegate(prisma.user, 'findUnique', async () => ({
      id: 'user-log',
      email: 'log@rise11.in',
      name: 'Logistics Officer',
      isSuperAdmin: false,
      isActive: true,
      defaultCompanyId: 'comp-1',
    }));

    stubDelegate(prisma.userCompanyRole, 'findMany', async () => [
      {
        companyId: 'comp-1',
        branchId: 'br-1',
        role: {
          code: 'LOGISTICS_OFFICER',
          permissions: [{ permission: { code: 'po:read' } }],
        },
      },
    ]);

    stubDelegate(prisma.company, 'findUnique', async () => ({ id: 'comp-1', isActive: true }));
    stubDelegate(prisma.branch, 'findFirst', async () => ({ id: 'br-1', companyId: 'comp-1', isActive: true }));
    stubDelegate(prisma.financialYear, 'findFirst', async () => ({ id: 'fy-1', companyId: 'comp-1', isActive: true }));

    const token = jwt.sign({ sub: 'user-log', email: 'log@rise11.in' }, env.jwtSecret);
    const res = await request(app)
      .patch('/api/purchase-orders/po-1/approval')
      .set('Authorization', `Bearer ${token}`)
      .set('x-company-id', 'comp-1')
      .send({ action: 'APPROVE' });

    assert.equal(res.status, 403);
    assert.match(res.body.error, /po:approve/);
  });

  it('rejects TRANSPORTER_SOURCED PO without transporterId with 400', async () => {
    stubDelegate(prisma.user, 'findUnique', async () => ({
      id: 'user-admin',
      email: 'admin@rise11.in',
      name: 'Super Admin',
      isSuperAdmin: true,
      isActive: true,
      defaultCompanyId: 'comp-1',
    }));
    stubDelegate(prisma.userCompanyRole, 'findMany', async () => []);
    stubDelegate(prisma.company, 'findUnique', async () => ({ id: 'comp-1', isActive: true }));
    stubDelegate(prisma.branch, 'findFirst', async () => ({ id: 'br-1', companyId: 'comp-1', isActive: true }));
    stubDelegate(prisma.financialYear, 'findFirst', async () => ({ id: 'fy-1', companyId: 'comp-1', isActive: true }));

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

    assert.equal(res.status, 400);
    assert.match(res.body.error, /Transporter is required/i);
  });

  it('parses pagination & Asia/Kolkata date ranges accurately', () => {
    const req: any = {
      query: { page: '2', limit: '25', search: 'Deccan', fromDate: '2026-12-01', toDate: '2026-12-14' },
    };
    const p = parsePagination(req);
    assert.equal(p.page, 2);
    assert.equal(p.limit, 25);
    assert.equal(p.skip, 25);
    assert.equal(p.search, 'Deccan');
    assert.equal(p.fromDate?.toISOString(), '2026-11-30T18:30:00.000Z');
    assert.equal(p.toDate?.toISOString(), '2026-12-14T18:29:59.999Z');
  });

  it('generates unique padded document numbers per company and financial year', async () => {
    const mockTx: any = {
      company: { findUniqueOrThrow: async () => ({ code: 'R11' }) },
      financialYear: { findUniqueOrThrow: async () => ({ code: '2026-27' }) },
      documentSequence: {
        upsert: async () => ({ prefix: 'R11/2026-27/GRN', lastNumber: 7 }),
      },
    };
    const docNo = await generateDocNumber(mockTx, 'comp-1', 'fy-1', 'GRN');
    assert.equal(docNo, 'R11/2026-27/GRN/0007');
  });

  it('prevents duplicate GRN of the same type for the same dispatch (409)', async () => {
    stubDelegate(prisma.user, 'findUnique', async () => ({
      id: 'user-admin',
      email: 'admin@rise11.in',
      name: 'Super Admin',
      isSuperAdmin: true,
      isActive: true,
      defaultCompanyId: 'comp-1',
    }));
    stubDelegate(prisma.userCompanyRole, 'findMany', async () => []);
    stubDelegate(prisma.company, 'findUnique', async () => ({ id: 'comp-1', isActive: true }));
    stubDelegate(prisma.branch, 'findFirst', async () => ({ id: 'br-1', companyId: 'comp-1', isActive: true }));
    stubDelegate(prisma.financialYear, 'findFirst', async () => ({ id: 'fy-1', companyId: 'comp-1', isActive: true }));

    stubDelegate(prisma, '$transaction', async (fn: any) => {
      const tx = {
        gRN: {
          findFirst: async () => ({ id: 'grn-existing', docNumber: 'R11/2026-27/SGRN/0001' }),
        },
      };
      return fn(tx);
    });

    const token = jwt.sign({ sub: 'user-admin', email: 'admin@rise11.in' }, env.jwtSecret);
    const res = await request(app)
      .post('/api/grns')
      .set('Authorization', `Bearer ${token}`)
      .set('x-company-id', 'comp-1')
      .send({
        grnType: 'SERVICE',
        procurementMode: 'DIRECT_CRUSHER',
        dispatchId: 'dsp-1',
        grnDate: '2026-12-14',
        freightAmount: 4500,
      });

    assert.equal(res.status, 409);
    assert.match(res.body.error, /already exists/i);
  });

  it('requires accounting:approve permission to reverse a posted ledger entry (403)', async () => {
    stubDelegate(prisma.user, 'findUnique', async () => ({
      id: 'user-acc-jr',
      email: 'accjr@rise11.in',
      name: 'Accounts Junior',
      isSuperAdmin: false,
      isActive: true,
      defaultCompanyId: 'comp-1',
    }));
    stubDelegate(prisma.userCompanyRole, 'findMany', async () => [
      {
        companyId: 'comp-1',
        branchId: 'br-1',
        role: {
          code: 'ACCOUNTS_JUNIOR',
          permissions: [{ permission: { code: 'accounting:write' } }],
        },
      },
    ]);
    stubDelegate(prisma.company, 'findUnique', async () => ({ id: 'comp-1', isActive: true }));
    stubDelegate(prisma.branch, 'findFirst', async () => ({ id: 'br-1', companyId: 'comp-1', isActive: true }));
    stubDelegate(prisma.financialYear, 'findFirst', async () => ({ id: 'fy-1', companyId: 'comp-1', isActive: true }));

    const token = jwt.sign({ sub: 'user-acc-jr', email: 'accjr@rise11.in' }, env.jwtSecret);
    const res = await request(app)
      .post('/api/accounting/ledger/le-1/reverse')
      .set('Authorization', `Bearer ${token}`)
      .set('x-company-id', 'comp-1')
      .send({ reason: 'Wrong party' });

    assert.equal(res.status, 403);
    assert.match(res.body.error, /accounting:approve/);
  });
});
