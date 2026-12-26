import { Router } from 'express';
import { prisma } from '../config/prisma';
import { authenticate, requireCompanyContext, requirePermission } from '../middleware/auth';
import { paginatedResponse, parsePagination } from '../utils/pagination';
import { sendExcelWorkbook } from '../utils/excelExport';

const router = Router();
router.use(authenticate, requireCompanyContext);

// Dashboard KPIs (with optional fromDate / toDate filters)
router.get('/dashboard', requirePermission('reports:read'), async (req, res, next) => {
  try {
    const companyId = req.ctx!.companyId;
    const financialYearId = req.ctx!.financialYearId;
    const { fromDate, toDate } = parsePagination(req);
    const dateRange = fromDate || toDate
      ? {
          ...(fromDate ? { gte: fromDate } : {}),
          ...(toDate ? { lte: toDate } : {}),
        }
      : undefined;

    const [
      salesAgg,
      purchaseAgg,
      pendingPoCount,
      pendingSoCount,
      unverifiedGrnCount,
      unverifiedServiceGrnCount,
      activeDispatchCount,
      deliveredDispatchCount,
      materials,
      ledgerEntries,
      clients,
      vendors,
      transporters,
      recentDispatches,
      notifications,
    ] = await Promise.all([
      prisma.salesOrder.aggregate({
        where: { companyId, financialYearId, status: { not: 'CANCELLED' }, ...(dateRange ? { orderDate: dateRange } : {}) },
        _sum: { totalAmount: true },
        _count: true,
      }),
      prisma.purchaseOrder.aggregate({
        where: { companyId, financialYearId, status: { not: 'CANCELLED' }, ...(dateRange ? { orderDate: dateRange } : {}) },
        _sum: { totalAmount: true },
        _count: true,
      }),
      prisma.purchaseOrder.count({
        where: { companyId, financialYearId, approvalStatus: 'PENDING_APPROVAL' },
      }),
      prisma.salesOrder.count({
        where: { companyId, financialYearId, approvalStatus: 'PENDING_APPROVAL' },
      }),
      prisma.gRN.count({
        where: { companyId, financialYearId, grnType: 'MATERIAL', verificationStatus: 'UNVERIFIED' },
      }),
      prisma.gRN.count({
        where: { companyId, financialYearId, grnType: 'SERVICE', verificationStatus: 'UNVERIFIED' },
      }),
      prisma.vehicleDispatch.count({
        where: { companyId, financialYearId, status: { in: ['PENDING', 'PLANNED', 'ASSIGNED', 'AT_CRUSHER', 'LOADING', 'LOADED', 'IN_TRANSIT', 'REACHED_DESTINATION'] } },
      }),
      prisma.vehicleDispatch.count({
        where: { companyId, financialYearId, status: { in: ['DELIVERED', 'COMPLETED'] } },
      }),
      prisma.material.findMany({ where: { companyId, isActive: true }, include: { unit: true } }),
      prisma.ledgerEntry.findMany({ where: { companyId } }),
      prisma.client.findMany({ where: { companyId }, select: { id: true, openingBalance: true } }),
      prisma.vendor.findMany({ where: { companyId }, select: { id: true, openingBalance: true } }),
      prisma.transporter.findMany({ where: { companyId }, select: { id: true, openingBalance: true } }),
      prisma.vehicleDispatch.findMany({
        where: { companyId, financialYearId },
        include: { vehicle: true, logisticsPlan: { include: { client: true } } },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      prisma.notification.findMany({
        where: { companyId },
        orderBy: { createdAt: 'desc' },
        take: 8,
      }),
    ]);

    const lowStockMaterials = materials.filter(
      (m) => Number(m.currentStock) <= Number(m.minStock)
    );

    let receivables = clients.reduce((s, c) => s + Number(c.openingBalance), 0);
    let payables =
      vendors.reduce((s, v) => s + Number(v.openingBalance), 0) +
      transporters.reduce((s, t) => s + Number(t.openingBalance), 0);

    for (const e of ledgerEntries) {
      const amt = Number(e.amount);
      if (e.partyType === 'CLIENT') {
        receivables += e.direction === 'DEBIT' ? amt : -amt;
      } else {
        payables += e.direction === 'CREDIT' ? amt : -amt;
      }
    }

    const totalSales = Number(salesAgg._sum.totalAmount || 0);
    const totalPurchases = Number(purchaseAgg._sum.totalAmount || 0);

    res.json({
      data: {
        kpis: {
          totalSales,
          totalPurchases,
          grossMargin: Number((totalSales - totalPurchases).toFixed(2)),
          salesOrderCount: salesAgg._count,
          purchaseOrderCount: purchaseAgg._count,
          pendingApprovals: pendingPoCount + pendingSoCount,
          unverifiedGrns: unverifiedGrnCount,
          unverifiedServiceGrns: unverifiedServiceGrnCount,
          activeDispatches: activeDispatchCount,
          deliveredDispatches: deliveredDispatchCount,
          receivablesOutstanding: Number(receivables.toFixed(2)),
          payablesOutstanding: Number(payables.toFixed(2)),
          lowStockCount: lowStockMaterials.length,
        },
        lowStockMaterials,
        recentDispatches,
        notifications,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Stock Ledger
router.get('/stock-ledger', requirePermission('reports:read'), async (req, res, next) => {
  try {
    const { page, limit, skip, fromDate, toDate } = parsePagination(req);
    const materialId = typeof req.query.materialId === 'string' && req.query.materialId !== 'ALL'
      ? req.query.materialId
      : undefined;

    const where = {
      companyId: req.ctx!.companyId,
      ...(materialId ? { materialId } : {}),
      ...(fromDate || toDate
        ? {
            movementDate: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.stockLedger.findMany({
        where,
        include: { material: { include: { unit: true } }, branch: true },
        orderBy: [{ movementDate: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      prisma.stockLedger.count({ where }),
    ]);

    res.json(paginatedResponse(rows, total, page, limit));
  } catch (err) {
    next(err);
  }
});

// Profitability by Procurement Mode (Direct Crusher vs Transporter-Sourced)
router.get('/profitability', requirePermission('reports:read'), async (req, res, next) => {
  try {
    const grns = await prisma.gRN.findMany({
      where: {
        companyId: req.ctx!.companyId,
        financialYearId: req.ctx!.financialYearId,
        verificationStatus: 'VERIFIED',
      },
    });

    const summary = {
      DIRECT_CRUSHER: { count: 0, materialCost: 0, freightCost: 0, deductions: 0, netPayable: 0, billedToClient: 0, margin: 0 },
      TRANSPORTER_SOURCED: { count: 0, materialCost: 0, freightCost: 0, deductions: 0, netPayable: 0, billedToClient: 0, margin: 0 },
      FOR: { count: 0, materialCost: 0, freightCost: 0, deductions: 0, netPayable: 0, billedToClient: 0, margin: 0 },
      OTHER_SUPPLIER: { count: 0, materialCost: 0, freightCost: 0, deductions: 0, netPayable: 0, billedToClient: 0, margin: 0 },
    };

    for (const g of grns) {
      const bucket = summary[g.procurementMode];
      bucket.count += 1;
      bucket.materialCost += Number(g.materialAmount);
      bucket.freightCost += Number(g.freightAmount);
      bucket.deductions += Number(g.deductionAmount);
      bucket.netPayable += Number(g.netPayableAmount);
      bucket.billedToClient += Number(g.clientBillAmount);
      bucket.margin += Number(g.clientBillAmount) - Number(g.netPayableAmount);
    }

    res.json({ data: summary });
  } catch (err) {
    next(err);
  }
});

// Consolidated Multi-Company Management Report
router.get('/consolidated', requirePermission('reports:read'), async (req, res, next) => {
  try {
    let companyIds: string[];
    if (req.user!.isSuperAdmin) {
      const comps = await prisma.company.findMany({ where: { isActive: true }, select: { id: true } });
      companyIds = comps.map((c) => c.id);
    } else {
      const roles = await prisma.userCompanyRole.findMany({
        where: { userId: req.user!.id, isActive: true },
        select: { companyId: true },
      });
      companyIds = [...new Set(roles.map((r) => r.companyId))];
    }

    const [companies, salesGrouped, purchaseGrouped, grnsGrouped] = await Promise.all([
      prisma.company.findMany({
        where: { id: { in: companyIds } },
        select: { id: true, code: true, name: true },
      }),
      prisma.salesOrder.groupBy({
        by: ['companyId'],
        where: { companyId: { in: companyIds }, status: { not: 'CANCELLED' } },
        _sum: { totalAmount: true },
        _count: true,
      }),
      prisma.purchaseOrder.groupBy({
        by: ['companyId'],
        where: { companyId: { in: companyIds }, status: { not: 'CANCELLED' } },
        _sum: { totalAmount: true },
        _count: true,
      }),
      prisma.gRN.groupBy({
        by: ['companyId'],
        where: { companyId: { in: companyIds }, verificationStatus: 'VERIFIED' },
        _count: true,
      }),
    ]);

    const salesMap = new Map(salesGrouped.map((s) => [s.companyId, s]));
    const poMap = new Map(purchaseGrouped.map((p) => [p.companyId, p]));
    const grnMap = new Map(grnsGrouped.map((g) => [g.companyId, g._count]));

    const comparison = companies.map((c) => {
      const s = salesMap.get(c.id);
      const p = poMap.get(c.id);
      const totalSales = Number(s?._sum.totalAmount || 0);
      const totalPurchases = Number(p?._sum.totalAmount || 0);
      return {
        companyId: c.id,
        code: c.code,
        name: c.name,
        totalSales,
        totalPurchases,
        grossMargin: Number((totalSales - totalPurchases).toFixed(2)),
        salesOrders: s?._count || 0,
        purchaseOrders: p?._count || 0,
        verifiedGrns: grnMap.get(c.id) || 0,
      };
    });

    res.json({ data: comparison });
  } catch (err) {
    next(err);
  }
});

// Comprehensive Purchase, Sales & Management Analytics
router.get('/analytics', requirePermission('reports:read'), async (req, res, next) => {
  try {
    const companyId = req.ctx!.companyId;
    const financialYearId = req.ctx!.financialYearId;

    const [pos, sos, grns, dispatches, payments] = await Promise.all([
      prisma.purchaseOrder.findMany({
        where: { companyId, financialYearId },
        include: { vendor: true, items: { include: { material: true, unit: true } } },
      }),
      prisma.salesOrder.findMany({
        where: { companyId, financialYearId },
        include: { client: true, items: { include: { material: true, unit: true } } },
      }),
      prisma.gRN.findMany({
        where: { companyId, financialYearId },
        include: { vendor: true, transporter: true, items: { include: { material: true } } },
      }),
      prisma.vehicleDispatch.findMany({
        where: { companyId, financialYearId, status: { in: ['PLANNED', 'ASSIGNED', 'LOADING', 'LOADED', 'IN_TRANSIT', 'REACHED_DESTINATION'] } },
        include: { vehicle: true, transporter: true },
      }),
      prisma.payment.findMany({
        where: { companyId, financialYearId, paymentType: 'RECEIPT' },
      }),
    ]);

    const activePos = pos.filter((p) => !p.isInactive && p.status !== 'CANCELLED');
    const inactivePos = pos.filter((p) => p.isInactive || p.status === 'SUPERSEDED');

    const qtyVariations = grns.map((g) => {
      const mat = g.items[0]?.material;
      const allowedPct = Number(mat?.tolerancePercent ?? 2);
      const challan = Number(g.challanQty || 0);
      const wbNet = Number(g.weighbridgeNet || 0);
      const diff = wbNet - challan;
      const actualPct = challan > 0 ? Number(((diff / challan) * 100).toFixed(2)) : 0;
      return {
        grnNo: g.docNumber,
        grnDate: g.grnDate,
        material: mat?.name || 'Material',
        party: g.vendor?.name || g.transporter?.name || '-',
        challanQty: challan,
        weighbridgeNet: wbNet,
        diffQty: Number(diff.toFixed(3)),
        allowedPercent: allowedPct,
        actualPercent: actualPct,
        exceeded: Math.abs(actualPct) > allowedPct,
      };
    });

    res.json({
      data: {
        purchase: { activePos, inactivePos, topVendors: [], topItems: [], poBillRates: [] },
        sales: {
          totalSalesOrders: sos.length,
          totalSalesValue: sos.reduce((s, x) => s + Number(x.totalAmount), 0),
          inactiveSos: sos.filter((s) => s.isInactive || s.status === 'SUPERSEDED'),
          pendingSos: [],
          salesPersonWise: [],
          topClients: [],
          orderVsPo: {
            salesOrderValue: sos.reduce((s, x) => s + Number(x.totalAmount), 0),
            purchaseOrderValue: pos.reduce((s, x) => s + Number(x.totalAmount), 0),
            salesCount: sos.length,
            purchaseCount: pos.length,
          },
          unbilledMaterialSos: [],
        },
        management: {
          totalReceived: payments.reduce((s, p) => s + Number(p.amount), 0),
          unverifiedGrnSummary: grns.filter((g) => g.verificationStatus === 'UNVERIFIED'),
          inTransitVehicles: dispatches,
          qtyVariations,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// Excel Exports
router.get('/export/register.xlsx', requirePermission('reports:read'), async (req, res, next) => {
  try {
    const grns = await prisma.gRN.findMany({
      where: { companyId: req.ctx!.companyId, financialYearId: req.ctx!.financialYearId },
      include: { vendor: true, transporter: true, client: true },
      orderBy: { grnDate: 'desc' },
    });

    await sendExcelWorkbook(
      res,
      'raise11-grn-register.xlsx',
      'GRN Register',
      [
        { header: 'GRN No', key: 'docNumber', width: 22 },
        { header: 'Date', key: 'date', width: 14 },
        { header: 'Type', key: 'grnType', width: 12 },
        { header: 'Mode', key: 'mode', width: 22 },
        { header: 'Verification', key: 'verification', width: 14 },
        { header: 'Vendor/Crusher', key: 'vendor', width: 24 },
        { header: 'Transporter', key: 'transporter', width: 24 },
        { header: 'Client', key: 'client', width: 24 },
        { header: 'Challan Qty', key: 'challanQty', width: 14 },
        { header: 'Weighbridge Net', key: 'wbNet', width: 16 },
        { header: 'Shortage', key: 'shortage', width: 12 },
        { header: 'Net Payable (INR)', key: 'payable', width: 18 },
        { header: 'Client Bill (INR)', key: 'billable', width: 18 },
      ],
      grns.map((g) => ({
        docNumber: g.docNumber,
        date: new Date(g.grnDate).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }),
        grnType: g.grnType,
        mode: g.procurementMode,
        verification: g.verificationStatus,
        vendor: g.vendor?.name || '-',
        transporter: g.transporter?.name || '-',
        client: g.client?.name || '-',
        challanQty: Number(g.challanQty),
        wbNet: Number(g.weighbridgeNet),
        shortage: Number(g.shortageQty),
        payable: Number(g.netPayableAmount),
        billable: Number(g.clientBillAmount),
      }))
    );
  } catch (err) {
    next(err);
  }
});

router.get('/export/stock-ledger.xlsx', requirePermission('reports:read'), async (req, res, next) => {
  try {
    const rows = await prisma.stockLedger.findMany({
      where: { companyId: req.ctx!.companyId },
      include: { material: { include: { unit: true } } },
      orderBy: { movementDate: 'desc' },
      take: 1000,
    });

    await sendExcelWorkbook(
      res,
      'raise11-stock-ledger.xlsx',
      'Stock Ledger',
      [
        { header: 'Date', key: 'date', width: 14 },
        { header: 'Material', key: 'material', width: 28 },
        { header: 'Movement', key: 'movement', width: 16 },
        { header: 'Ref Doc', key: 'refDoc', width: 20 },
        { header: 'Qty In', key: 'qtyIn', width: 12 },
        { header: 'Qty Out', key: 'qtyOut', width: 12 },
        { header: 'Balance', key: 'balance', width: 14 },
        { header: 'Value (INR)', key: 'value', width: 16 },
      ],
      rows.map((r) => ({
        date: new Date(r.movementDate).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }),
        material: `${r.material.name} (${r.material.unit.code})`,
        movement: r.movementType,
        refDoc: r.referenceDocNo,
        qtyIn: Number(r.qtyIn),
        qtyOut: Number(r.qtyOut),
        balance: Number(r.balanceAfter),
        value: Number(r.valueAmount),
      }))
    );
  } catch (err) {
    next(err);
  }
});

// Notifications
router.get('/notifications', async (req, res, next) => {
  try {
    const notifications = await prisma.notification.findMany({
      where: { companyId: req.ctx!.companyId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    res.json({ data: notifications });
  } catch (err) {
    next(err);
  }
});

router.patch('/notifications/:id/read', async (req, res, next) => {
  try {
    await prisma.notification.updateMany({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
      data: { isRead: true },
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/notifications/read-all', async (req, res, next) => {
  try {
    await prisma.notification.updateMany({
      where: { companyId: req.ctx!.companyId, isRead: false },
      data: { isRead: true },
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
