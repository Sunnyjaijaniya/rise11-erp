import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, requireCompanyContext, requirePermission } from '../middleware/auth';
import { createNotification, writeAuditLog } from '../utils/audit';
import { generateDocNumber } from '../utils/docNumber';
import { paginatedResponse, parsePagination } from '../utils/pagination';
import { sendSalesOrderPdf } from '../utils/pdfExport';

const router = Router();
router.use(authenticate, requireCompanyContext);

const createSoSchema = z.object({
  clientId: z.string().min(1),
  siteAddress: z.string().min(3),
  orderDate: z.string(),
  deliveryDate: z.string().optional().nullable(),
  expiryDate: z.string().optional().nullable(),
  salesPerson: z.string().optional(),
  paymentTerms: z.string().optional(),
  billingTerms: z.string().optional(),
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

router.get('/', requirePermission('so:read'), async (req, res, next) => {
  try {
    const { page, limit, skip, search, fromDate, toDate } = parsePagination(req);
    const approvalStatus = typeof req.query.approvalStatus === 'string' && req.query.approvalStatus !== 'ALL'
      ? (req.query.approvalStatus as 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'CANCELLED')
      : undefined;

    const where = {
      companyId: req.ctx!.companyId,
      financialYearId: req.ctx!.financialYearId,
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
              { siteAddress: { contains: search, mode: 'insensitive' as const } },
              { client: { name: { contains: search, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.salesOrder.findMany({
        where,
        include: {
          client: { select: { id: true, code: true, name: true } },
          branch: { select: { id: true, code: true, name: true } },
          items: { include: { material: true, unit: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.salesOrder.count({ where }),
    ]);

    res.json(paginatedResponse(rows, total, page, limit));
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requirePermission('so:read'), async (req, res, next) => {
  try {
    const so = await prisma.salesOrder.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
      include: {
        client: true,
        branch: true,
        financialYear: true,
        items: { include: { material: true, unit: true } },
        logisticsPlans: true,
        grns: true,
      },
    });
    res.json({ data: so });
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('so:create'), async (req, res, next) => {
  try {
    const body = createSoSchema.parse(req.body);

    const so = await prisma.$transaction(async (tx) => {
      const docNumber = await generateDocNumber(
        tx,
        req.ctx!.companyId,
        req.ctx!.financialYearId,
        'SO'
      );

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

      const totalAmount = subtotal + gstAmount;
      const approvalStatus = body.submitForApproval ? 'PENDING_APPROVAL' : 'DRAFT';

      const created = await tx.salesOrder.create({
        data: {
          docNumber,
          companyId: req.ctx!.companyId,
          branchId: req.ctx!.branchId,
          financialYearId: req.ctx!.financialYearId,
          clientId: body.clientId,
          siteAddress: body.siteAddress,
          orderDate: new Date(`${body.orderDate}T00:00:00+05:30`),
          deliveryDate: body.deliveryDate ? new Date(`${body.deliveryDate}T00:00:00+05:30`) : null,
          expiryDate: body.expiryDate ? new Date(`${body.expiryDate}T00:00:00+05:30`) : null,
          salesPerson: body.salesPerson,
          paymentTerms: body.paymentTerms,
          billingTerms: body.billingTerms,
          status: approvalStatus,
          approvalStatus,
          subtotal: Number(subtotal.toFixed(2)),
          gstAmount: Number(gstAmount.toFixed(2)),
          totalAmount: Number(totalAmount.toFixed(2)),
          remarks: body.remarks,
          createdById: req.user!.id,
          items: { create: itemRows },
        },
        include: {
          client: true,
          items: { include: { material: true, unit: true } },
        },
      });

      await writeAuditLog(tx, {
        companyId: req.ctx!.companyId,
        branchId: req.ctx!.branchId,
        financialYearId: req.ctx!.financialYearId,
        userId: req.user!.id,
        entityType: 'SalesOrder',
        entityId: created.id,
        action: 'CREATE',
        afterData: { docNumber, totalAmount: created.totalAmount },
        ipAddress: req.ip,
      });

      if (approvalStatus === 'PENDING_APPROVAL') {
        await createNotification(tx, {
          companyId: req.ctx!.companyId,
          title: `SO ${docNumber} awaiting approval`,
          message: `Sales Order ${docNumber} for ₹${Number(totalAmount).toLocaleString('en-IN')} needs approval.`,
          type: 'INFO',
          entityType: 'SalesOrder',
          entityId: created.id,
        });
      }

      // Auto-inactivate previous open SO(s) for the same client & notify team
      const prevSos = await tx.salesOrder.findMany({
        where: {
          companyId: req.ctx!.companyId,
          clientId: body.clientId,
          id: { not: created.id },
          isInactive: false,
          status: { notIn: ['CANCELLED', 'COMPLETED', 'SUPERSEDED'] },
        },
      });
      for (const oldSo of prevSos) {
        await tx.salesOrder.update({
          where: { id: oldSo.id },
          data: { isInactive: true, status: 'SUPERSEDED', supersededByDocNo: docNumber },
        });
        await createNotification(tx, {
          companyId: req.ctx!.companyId,
          title: `Previous SO ${oldSo.docNumber} Marked Inactive`,
          message: `Client ${created.client.name} has a new SO ${docNumber}. Previous SO ${oldSo.docNumber} is now INACTIVE.`,
          type: 'WARNING',
          entityType: 'SalesOrder',
          entityId: oldSo.id,
        });
      }

      return created;
    });

    res.status(201).json({ data: so });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/approval', requirePermission('so:approve'), async (req, res, next) => {
  try {
    const schema = z.object({
      action: z.enum(['APPROVE', 'REJECT', 'CANCEL']),
      remarks: z.string().optional(),
    });
    const { action, remarks } = schema.parse(req.body);

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.salesOrder.findFirstOrThrow({
        where: { id: req.params.id, companyId: req.ctx!.companyId },
      });

      const nextApproval =
        action === 'APPROVE' ? 'APPROVED' : action === 'REJECT' ? 'REJECTED' : 'CANCELLED';
      const nextStatus = action === 'APPROVE' ? 'APPROVED' : 'CANCELLED';

      const so = await tx.salesOrder.update({
        where: { id: existing.id },
        data: {
          approvalStatus: nextApproval,
          status: nextStatus,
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
        entityType: 'SalesOrder',
        entityId: so.id,
        action,
        beforeData: { approvalStatus: existing.approvalStatus },
        afterData: { approvalStatus: so.approvalStatus },
        ipAddress: req.ip,
      });

      return so;
    });

    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/pdf', requirePermission('so:read'), async (req, res, next) => {
  try {
    const so = await prisma.salesOrder.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
      include: {
        company: true,
        branch: true,
        client: true,
        items: { include: { material: true, unit: true } },
      },
    });
    sendSalesOrderPdf(res, so);
  } catch (err) {
    next(err);
  }
});

export default router;
