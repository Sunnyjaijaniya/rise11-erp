import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, requireCompanyContext, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { createNotification, writeAuditLog } from '../utils/audit';
import { generateDocNumber } from '../utils/docNumber';
import { paginatedResponse, parsePagination } from '../utils/pagination';
import { sendPurchaseOrderPdf } from '../utils/pdfExport';
import { sendExcelWorkbook } from '../utils/excelExport';

const router = Router();
router.use(authenticate, requireCompanyContext);

const createPoSchema = z.object({
  procurementMode: z.enum(['DIRECT_CRUSHER', 'TRANSPORTER_SOURCED', 'FOR', 'OTHER_SUPPLIER']),
  vendorId: z.string().min(1),
  transporterId: z.string().optional().nullable(),
  linkedSalesOrderId: z.string().optional().nullable(),
  orderDate: z.string(),
  expectedDate: z.string().optional().nullable(),
  vendorAddress: z.string().optional(),
  deliveryLocation: z.string().optional(),
  paymentTerms: z.string().optional(),
  billingTerms: z.string().optional(),
  freightEstimate: z.number().nonnegative().default(0),
  otherCharges: z.number().nonnegative().default(0),
  remarks: z.string().optional(),
  submitForApproval: z.boolean().default(true),
  items: z
    .array(
      z.object({
        materialId: z.string().min(1),
        unitId: z.string().min(1),
        qty: z.number().positive(),
        rate: z.number().nonnegative(),
        gstPercent: z.number().min(0).max(28).default(5),
      })
    )
    .min(1),
});

router.get('/', requirePermission('po:read'), async (req, res, next) => {
  try {
    const { page, limit, skip, search, fromDate, toDate } = parsePagination(req);
    const procurementMode = typeof req.query.procurementMode === 'string' && req.query.procurementMode !== 'ALL'
      ? (req.query.procurementMode as 'DIRECT_CRUSHER' | 'TRANSPORTER_SOURCED' | 'FOR' | 'OTHER_SUPPLIER')
      : undefined;
    const approvalStatus = typeof req.query.approvalStatus === 'string' && req.query.approvalStatus !== 'ALL'
      ? (req.query.approvalStatus as 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'CANCELLED')
      : undefined;

    const where = {
      companyId: req.ctx!.companyId,
      financialYearId: req.ctx!.financialYearId,
      ...(procurementMode ? { procurementMode } : {}),
      ...(approvalStatus ? { approvalStatus } : {}),
      ...(fromDate || toDate
        ? {
            orderDate: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { docNumber: { contains: search, mode: 'insensitive' as const } },
              { vendor: { name: { contains: search, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.purchaseOrder.findMany({
        where,
        include: {
          vendor: { select: { id: true, code: true, name: true, vendorType: true } },
          transporter: { select: { id: true, code: true, name: true } },
          linkedSalesOrder: { select: { id: true, docNumber: true } },
          branch: { select: { id: true, code: true, name: true } },
          items: { include: { material: true, unit: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.purchaseOrder.count({ where }),
    ]);

    res.json(paginatedResponse(rows, total, page, limit));
  } catch (err) {
    next(err);
  }
});

router.get('/export/excel', requirePermission('po:read'), async (req, res, next) => {
  try {
    const pos = await prisma.purchaseOrder.findMany({
      where: { companyId: req.ctx!.companyId, financialYearId: req.ctx!.financialYearId },
      include: { vendor: true, transporter: true },
      orderBy: { orderDate: 'desc' },
    });
    await sendExcelWorkbook(
      res,
      'purchase-orders.xlsx',
      'Purchase Orders',
      [
        { header: 'PO Number', key: 'docNumber', width: 22 },
        { header: 'Date', key: 'date', width: 14 },
        { header: 'Mode', key: 'mode', width: 20 },
        { header: 'Vendor/Crusher', key: 'vendor', width: 26 },
        { header: 'Transporter', key: 'transporter', width: 24 },
        { header: 'Total (INR)', key: 'total', width: 16 },
        { header: 'Approval', key: 'approval', width: 16 },
      ],
      pos.map((p) => ({
        docNumber: p.docNumber,
        date: new Date(p.orderDate).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }),
        mode: p.procurementMode,
        vendor: p.vendor.name,
        transporter: p.transporter?.name || '-',
        total: Number(p.totalAmount),
        approval: p.approvalStatus,
      }))
    );
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requirePermission('po:read'), async (req, res, next) => {
  try {
    const po = await prisma.purchaseOrder.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
      include: {
        vendor: true,
        transporter: true,
        linkedSalesOrder: true,
        branch: true,
        financialYear: true,
        items: { include: { material: true, unit: true } },
        logisticsPlans: true,
        grns: true,
      },
    });
    res.json({ data: po });
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('po:create'), async (req, res, next) => {
  try {
    const body = createPoSchema.parse(req.body);

    if (body.procurementMode === 'TRANSPORTER_SOURCED' && !body.transporterId) {
      throw new AppError('Transporter is required for Transporter-Sourced purchases', 400);
    }

    const po = await prisma.$transaction(async (tx) => {
      const docNumber = await generateDocNumber(tx, req.ctx!.companyId, req.ctx!.financialYearId, 'PO');

      let subtotal = 0;
      let gstAmount = 0;
      const itemRows = body.items.map((item) => {
        const base = item.qty * item.rate;
        const gst = (base * item.gstPercent) / 100;
        subtotal += base;
        gstAmount += gst;
        return {
          materialId: item.materialId,
          unitId: item.unitId,
          qty: item.qty,
          rate: item.rate,
          gstPercent: item.gstPercent,
          gstAmount: Number(gst.toFixed(2)),
          lineTotal: Number((base + gst).toFixed(2)),
        };
      });

      const totalAmount = subtotal + gstAmount + body.freightEstimate + body.otherCharges;
      const approvalStatus = body.submitForApproval ? 'PENDING_APPROVAL' : 'DRAFT';

      const created = await tx.purchaseOrder.create({
        data: {
          docNumber,
          companyId: req.ctx!.companyId,
          branchId: req.ctx!.branchId,
          financialYearId: req.ctx!.financialYearId,
          procurementMode: body.procurementMode,
          vendorId: body.vendorId,
          transporterId: body.transporterId || null,
          linkedSalesOrderId: body.linkedSalesOrderId || null,
          orderDate: new Date(`${body.orderDate}T00:00:00+05:30`),
          expectedDate: body.expectedDate ? new Date(`${body.expectedDate}T00:00:00+05:30`) : null,
          vendorAddress: body.vendorAddress,
          deliveryLocation: body.deliveryLocation,
          paymentTerms: body.paymentTerms,
          billingTerms: body.billingTerms,
          status: approvalStatus,
          approvalStatus,
          subtotal: Number(subtotal.toFixed(2)),
          gstAmount: Number(gstAmount.toFixed(2)),
          freightEstimate: Number(body.freightEstimate.toFixed(2)),
          otherCharges: Number(body.otherCharges.toFixed(2)),
          totalAmount: Number(totalAmount.toFixed(2)),
          remarks: body.remarks,
          createdById: req.user!.id,
          items: { create: itemRows },
        },
        include: {
          vendor: true,
          transporter: true,
          items: { include: { material: true, unit: true } },
        },
      });

      await writeAuditLog(tx, {
        companyId: req.ctx!.companyId,
        branchId: req.ctx!.branchId,
        financialYearId: req.ctx!.financialYearId,
        userId: req.user!.id,
        entityType: 'PurchaseOrder',
        entityId: created.id,
        action: 'CREATE',
        afterData: { docNumber, procurementMode: body.procurementMode, totalAmount: created.totalAmount },
        ipAddress: req.ip,
      });

      if (approvalStatus === 'PENDING_APPROVAL') {
        await createNotification(tx, {
          companyId: req.ctx!.companyId,
          title: `PO ${docNumber} awaiting approval`,
          message: `Purchase Order ${docNumber} (${body.procurementMode}) for ₹${Number(totalAmount).toLocaleString('en-IN')} needs approval.`,
          type: 'INFO',
          entityType: 'PurchaseOrder',
          entityId: created.id,
        });
      }

      // Auto-inactivate previous open PO(s) for the same party & notify team
      const prevPos = await tx.purchaseOrder.findMany({
        where: {
          companyId: req.ctx!.companyId,
          vendorId: body.vendorId,
          id: { not: created.id },
          isInactive: false,
          status: { notIn: ['CANCELLED', 'COMPLETED', 'SUPERSEDED'] },
        },
      });
      for (const oldPo of prevPos) {
        await tx.purchaseOrder.update({
          where: { id: oldPo.id },
          data: { isInactive: true, status: 'SUPERSEDED', supersededByDocNo: docNumber },
        });
        await createNotification(tx, {
          companyId: req.ctx!.companyId,
          title: `Previous PO ${oldPo.docNumber} Marked Inactive`,
          message: `Party ${created.vendor.name} has a new PO ${docNumber}. Previous PO ${oldPo.docNumber} is now INACTIVE.`,
          type: 'WARNING',
          entityType: 'PurchaseOrder',
          entityId: oldPo.id,
        });
      }

      return created;
    });

    res.status(201).json({ data: po });
  } catch (err) {
    next(err);
  }
});

// Amend Purchase Order Price
router.patch('/:id/amend-price', requirePermission('po:approve'), async (req, res, next) => {
  try {
    const schema = z.object({
      items: z.array(z.object({ itemId: z.string(), rate: z.number().nonnegative() })).min(1),
      reason: z.string().optional(),
    });
    const body = schema.parse(req.body);

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.purchaseOrder.findFirstOrThrow({
        where: { id: req.params.id, companyId: req.ctx!.companyId },
        include: { items: true, vendor: true },
      });

      let subtotal = 0;
      let gstAmount = 0;
      for (const item of existing.items) {
        const patch = body.items.find((x) => x.itemId === item.id);
        const newRate = patch ? patch.rate : Number(item.rate);
        const base = Number(item.qty) * newRate;
        const gst = (base * Number(item.gstPercent)) / 100;
        subtotal += base;
        gstAmount += gst;
        await tx.purchaseOrderItem.update({
          where: { id: item.id },
          data: { rate: newRate, gstAmount: Number(gst.toFixed(2)), lineTotal: Number((base + gst).toFixed(2)) },
        });
      }

      const totalAmount = subtotal + gstAmount + Number(existing.freightEstimate) + Number(existing.otherCharges);
      const po = await tx.purchaseOrder.update({
        where: { id: existing.id },
        data: {
          subtotal: Number(subtotal.toFixed(2)),
          gstAmount: Number(gstAmount.toFixed(2)),
          totalAmount: Number(totalAmount.toFixed(2)),
          updatedById: req.user!.id,
          remarks: body.reason ? `${existing.remarks || ''}\n[PRICE AMENDED]: ${body.reason}`.trim() : existing.remarks,
        },
        include: { vendor: true, items: { include: { material: true, unit: true } } },
      });

      await writeAuditLog(tx, {
        companyId: req.ctx!.companyId,
        userId: req.user!.id,
        entityType: 'PurchaseOrder',
        entityId: po.id,
        action: 'AMEND_PRICE',
        beforeData: { totalAmount: existing.totalAmount },
        afterData: { totalAmount: po.totalAmount, reason: body.reason },
        ipAddress: req.ip,
      });

      await createNotification(tx, {
        companyId: req.ctx!.companyId,
        title: `PO ${po.docNumber} Price Amended`,
        message: `Purchase rate amended for ${po.vendor.name}. New Total: ₹${Number(totalAmount).toLocaleString('en-IN')}.`,
        type: 'INFO',
        entityType: 'PurchaseOrder',
        entityId: po.id,
      });

      return po;
    });

    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/approval', requirePermission('po:approve'), async (req, res, next) => {
  try {
    const schema = z.object({
      action: z.enum(['APPROVE', 'REJECT', 'CANCEL']),
      remarks: z.string().optional(),
      cancelReason: z.string().optional(),
    });
    const { action, remarks, cancelReason } = schema.parse(req.body);

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.purchaseOrder.findFirstOrThrow({
        where: { id: req.params.id, companyId: req.ctx!.companyId },
      });

      const nextApproval =
        action === 'APPROVE' ? 'APPROVED' : action === 'REJECT' ? 'REJECTED' : 'CANCELLED';
      const nextStatus = action === 'APPROVE' ? 'APPROVED' : 'CANCELLED';

      const po = await tx.purchaseOrder.update({
        where: { id: existing.id },
        data: {
          approvalStatus: nextApproval,
          status: nextStatus,
          updatedById: req.user!.id,
          cancelReason: action === 'CANCEL' ? (cancelReason || remarks) : existing.cancelReason,
          approvedById: action === 'APPROVE' ? req.user!.id : existing.approvedById,
          approvedAt: action === 'APPROVE' ? new Date() : existing.approvedAt,
          remarks: remarks ? `${existing.remarks || ''}\n[${action}]: ${remarks}`.trim() : existing.remarks,
        },
      });

      await writeAuditLog(tx, {
        companyId: req.ctx!.companyId,
        branchId: req.ctx!.branchId,
        financialYearId: req.ctx!.financialYearId,
        userId: req.user!.id,
        entityType: 'PurchaseOrder',
        entityId: po.id,
        action,
        beforeData: { approvalStatus: existing.approvalStatus },
        afterData: { approvalStatus: po.approvalStatus },
        ipAddress: req.ip,
      });

      return po;
    });

    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/pdf', requirePermission('po:read'), async (req, res, next) => {
  try {
    const po = await prisma.purchaseOrder.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
      include: {
        company: true,
        branch: true,
        vendor: true,
        transporter: true,
        items: { include: { material: true, unit: true } },
      },
    });
    sendPurchaseOrderPdf(res, po);
  } catch (err) {
    next(err);
  }
});

export default router;
