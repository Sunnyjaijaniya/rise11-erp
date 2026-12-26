import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, requireCompanyContext, requirePermission } from '../middleware/auth';
import { upload } from '../middleware/upload';
import { writeAuditLog } from '../utils/audit';
import { generateDocNumber } from '../utils/docNumber';
import { paginatedResponse, parsePagination } from '../utils/pagination';

const router = Router();
router.use(authenticate, requireCompanyContext);

// Planning Dashboard Summary
router.get('/dashboard', requirePermission('logistics:read'), async (req, res, next) => {
  try {
    const companyId = req.ctx!.companyId;
    const financialYearId = req.ctx!.financialYearId;

    const [
      ordersAwaitingPlanning,
      dispatches,
      unverifiedMaterialGrns,
      unverifiedServiceGrns,
    ] = await Promise.all([
      prisma.salesOrder.count({
        where: { companyId, financialYearId, approvalStatus: 'APPROVED', status: { in: ['APPROVED', 'PLANNING_PENDING'] } },
      }),
      prisma.vehicleDispatch.groupBy({
        by: ['status'],
        where: { companyId, financialYearId },
        _count: true,
      }),
      prisma.gRN.count({
        where: { companyId, financialYearId, grnType: 'MATERIAL', verificationStatus: 'UNVERIFIED' },
      }),
      prisma.gRN.count({
        where: { companyId, financialYearId, grnType: 'SERVICE', verificationStatus: 'UNVERIFIED' },
      }),
    ]);

    const byStatus: Record<string, number> = {};
    for (const d of dispatches) byStatus[d.status] = d._count;

    res.json({
      data: {
        ordersAwaitingPlanning,
        vehicleRequired: byStatus.PENDING || 0,
        vehicleAssigned: (byStatus.PLANNED || 0) + (byStatus.ASSIGNED || 0),
        loadingPending: (byStatus.AT_CRUSHER || 0) + (byStatus.LOADING || 0),
        inTransit: (byStatus.LOADED || 0) + (byStatus.IN_TRANSIT || 0) + (byStatus.REACHED_DESTINATION || 0),
        delivered: (byStatus.DELIVERED || 0) + (byStatus.COMPLETED || 0),
        unverifiedMaterialGrns,
        unverifiedServiceGrns,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Logistics Plans
router.get('/plans', requirePermission('logistics:read'), async (req, res, next) => {
  try {
    const { page, limit, skip, search, fromDate, toDate } = parsePagination(req);
    const procurementMode = typeof req.query.procurementMode === 'string' && req.query.procurementMode !== 'ALL'
      ? (req.query.procurementMode as 'DIRECT_CRUSHER' | 'TRANSPORTER_SOURCED')
      : undefined;

    const where = {
      companyId: req.ctx!.companyId,
      financialYearId: req.ctx!.financialYearId,
      ...(procurementMode ? { procurementMode } : {}),
      ...(fromDate || toDate
        ? {
            plannedDate: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { docNumber: { contains: search, mode: 'insensitive' as const } },
              { sourceLocation: { contains: search, mode: 'insensitive' as const } },
              { destinationLocation: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.logisticsPlan.findMany({
        where,
        include: {
          purchaseOrder: { select: { id: true, docNumber: true } },
          salesOrder: { select: { id: true, docNumber: true } },
          crusherVendor: { select: { id: true, name: true } },
          transporter: { select: { id: true, name: true } },
          client: { select: { id: true, name: true } },
          dispatches: { include: { vehicle: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.logisticsPlan.count({ where }),
    ]);

    res.json(paginatedResponse(rows, total, page, limit));
  } catch (err) {
    next(err);
  }
});

router.post('/plans', requirePermission('logistics:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      procurementMode: z.enum(['DIRECT_CRUSHER', 'TRANSPORTER_SOURCED']),
      purchaseOrderId: z.string().optional().nullable(),
      salesOrderId: z.string().optional().nullable(),
      crusherVendorId: z.string().optional().nullable(),
      transporterId: z.string().optional().nullable(),
      clientId: z.string().optional().nullable(),
      sourceLocation: z.string().min(2),
      destinationLocation: z.string().min(2),
      plannedDate: z.string(),
      plannedQty: z.number().positive(),
      freightRatePerMt: z.number().nonnegative().default(0),
      remarks: z.string().optional(),
    });
    const body = schema.parse(req.body);

    const plan = await prisma.$transaction(async (tx) => {
      const docNumber = await generateDocNumber(
        tx,
        req.ctx!.companyId,
        req.ctx!.financialYearId,
        'LP'
      );

      const estimatedFreight = Number((body.plannedQty * body.freightRatePerMt).toFixed(2));

      const created = await tx.logisticsPlan.create({
        data: {
          docNumber,
          companyId: req.ctx!.companyId,
          branchId: req.ctx!.branchId,
          financialYearId: req.ctx!.financialYearId,
          procurementMode: body.procurementMode,
          purchaseOrderId: body.purchaseOrderId || null,
          salesOrderId: body.salesOrderId || null,
          crusherVendorId: body.crusherVendorId || null,
          transporterId: body.transporterId || null,
          clientId: body.clientId || null,
          sourceLocation: body.sourceLocation,
          destinationLocation: body.destinationLocation,
          plannedDate: new Date(`${body.plannedDate}T00:00:00+05:30`),
          plannedQty: body.plannedQty,
          freightRatePerMt: body.freightRatePerMt,
          estimatedFreight,
          remarks: body.remarks,
          createdById: req.user!.id,
        },
        include: {
          purchaseOrder: true,
          salesOrder: true,
          transporter: true,
          crusherVendor: true,
          client: true,
        },
      });

      await writeAuditLog(tx, {
        companyId: req.ctx!.companyId,
        branchId: req.ctx!.branchId,
        financialYearId: req.ctx!.financialYearId,
        userId: req.user!.id,
        entityType: 'LogisticsPlan',
        entityId: created.id,
        action: 'CREATE',
        afterData: { docNumber, plannedQty: created.plannedQty },
        ipAddress: req.ip,
      });

      return created;
    });

    res.status(201).json({ data: plan });
  } catch (err) {
    next(err);
  }
});

// Vehicle Dispatches (Vehicle Planning)
router.get('/dispatches', requirePermission('logistics:read'), async (req, res, next) => {
  try {
    const { page, limit, skip, search, fromDate, toDate } = parsePagination(req);
    const status = typeof req.query.status === 'string' && req.query.status !== 'ALL'
      ? (req.query.status as any)
      : undefined;

    const where = {
      companyId: req.ctx!.companyId,
      financialYearId: req.ctx!.financialYearId,
      ...(status ? { status } : {}),
      ...(fromDate || toDate
        ? {
            dispatchDate: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { docNumber: { contains: search, mode: 'insensitive' as const } },
              { driverName: { contains: search, mode: 'insensitive' as const } },
              { lrNumber: { contains: search, mode: 'insensitive' as const } },
              { vehicle: { registrationNo: { contains: search, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.vehicleDispatch.findMany({
        where,
        include: {
          logisticsPlan: {
            include: {
              purchaseOrder: { select: { id: true, docNumber: true } },
              salesOrder: { select: { id: true, docNumber: true } },
              client: { select: { id: true, name: true } },
              crusherVendor: { select: { id: true, name: true } },
            },
          },
          transporter: { select: { id: true, name: true } },
          vehicle: true,
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.vehicleDispatch.count({ where }),
    ]);

    res.json(paginatedResponse(rows, total, page, limit));
  } catch (err) {
    next(err);
  }
});

router.post('/dispatches', requirePermission('logistics:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      logisticsPlanId: z.string().min(1),
      transporterId: z.string().optional().nullable(),
      vehicleId: z.string().optional().nullable(),
      vehicleNo: z.string().min(3),
      vehicleType: z.string().optional(),
      driverName: z.string().min(2),
      driverPhone: z.string().optional(),
      lrNumber: z.string().optional(),
      ewayBillNo: z.string().optional(),
      dispatchDate: z.string(),
      loadedWeight: z.number().nonnegative().default(0),
      freightRate: z.number().nonnegative().default(0),
      remarks: z.string().optional(),
    });
    const body = schema.parse(req.body);

    const dispatch = await prisma.$transaction(async (tx) => {
      const docNumber = await generateDocNumber(
        tx,
        req.ctx!.companyId,
        req.ctx!.financialYearId,
        'DSP'
      );

      const freightAmount = Number((body.loadedWeight * body.freightRate).toFixed(2));

      const created = await tx.vehicleDispatch.create({
        data: {
          docNumber,
          companyId: req.ctx!.companyId,
          branchId: req.ctx!.branchId,
          financialYearId: req.ctx!.financialYearId,
          logisticsPlanId: body.logisticsPlanId,
          transporterId: body.transporterId || null,
          vehicleId: body.vehicleId || null,
          vehicleNo: body.vehicleNo.toUpperCase(),
          vehicleType: body.vehicleType,
          driverName: body.driverName,
          driverPhone: body.driverPhone,
          trackingHistory: [{ status: 'PLANNED', at: new Date().toISOString(), note: `Vehicle ${body.vehicleNo.toUpperCase()} planned with driver ${body.driverName}` }],
          lrNumber: body.lrNumber,
          ewayBillNo: body.ewayBillNo,
          dispatchDate: new Date(`${body.dispatchDate}T00:00:00+05:30`),
          loadedWeight: body.loadedWeight,
          freightRate: body.freightRate,
          freightAmount,
          status: 'PLANNED',
          remarks: body.remarks,
          createdById: req.user!.id,
        },
        include: { vehicle: true, transporter: true, logisticsPlan: true },
      });

      await writeAuditLog(tx, {
        companyId: req.ctx!.companyId,
        branchId: req.ctx!.branchId,
        financialYearId: req.ctx!.financialYearId,
        userId: req.user!.id,
        entityType: 'VehicleDispatch',
        entityId: created.id,
        action: 'CREATE',
        afterData: { docNumber, vehicleId: body.vehicleId },
        ipAddress: req.ip,
      });

      return created;
    });

    res.status(201).json({ data: dispatch });
  } catch (err) {
    next(err);
  }
});

router.patch('/dispatches/:id', requirePermission('logistics:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      status: z.enum([
        'PENDING', 'PLANNED', 'ASSIGNED', 'AT_CRUSHER', 'LOADING', 'LOADED',
        'IN_TRANSIT', 'REACHED_DESTINATION', 'DELIVERED', 'COMPLETED', 'CANCELLED',
      ]).optional(),
      loadedWeight: z.number().nonnegative().optional(),
      unloadedWeight: z.number().nonnegative().optional(),
      lrNumber: z.string().optional(),
      ewayBillNo: z.string().optional(),
      remarks: z.string().optional(),
    });
    const body = schema.parse(req.body);

    const existing = await prisma.vehicleDispatch.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
    });

    if ((body.status === 'DELIVERED' || body.status === 'COMPLETED') && !existing.deliveryDocId) {
      res.status(400).json({
        error: 'Buyer receiving/delivery document must be uploaded before marking Delivered/Completed. Trip remains In Transit.',
      });
      return;
    }

    const history = Array.isArray(existing.trackingHistory) ? [...(existing.trackingHistory as any[])] : [];
    if (body.status && body.status !== existing.status) {
      history.push({ status: body.status, at: new Date().toISOString(), note: `Status updated to ${body.status}` });
    }

    const updated = await prisma.vehicleDispatch.update({
      where: { id: existing.id },
      data: {
        ...body,
        cycleCompleted: body.status === 'DELIVERED' || body.status === 'COMPLETED' ? true : existing.cycleCompleted,
        trackingHistory: history,
      },
      include: { vehicle: true, transporter: true },
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/dispatches/:id/weighbridge-slip',
  requirePermission('logistics:write'),
  upload.single('file'),
  async (req, res, next) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'File is required' });
        return;
      }

      const existing = await prisma.vehicleDispatch.findFirstOrThrow({
        where: { id: req.params.id, companyId: req.ctx!.companyId },
      });

      const attachment = await prisma.$transaction(async (tx) => {
        const att = await tx.attachment.create({
          data: {
            companyId: req.ctx!.companyId,
            entityType: 'VehicleDispatch',
            entityId: existing.id,
            fileName: req.file!.filename,
            originalName: req.file!.originalname,
            mimeType: req.file!.mimetype,
            sizeBytes: req.file!.size,
            storagePath: req.file!.path,
            uploadedById: req.user!.id,
          },
        });

        await tx.vehicleDispatch.update({
          where: { id: existing.id },
          data: { weighbridgeSlipId: att.id },
        });

        return att;
      });

      res.status(201).json({ data: attachment });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/dispatches/:id/upload-doc', requirePermission('logistics:write'), async (req, res, next) => {
  try {
    const existing = await prisma.vehicleDispatch.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
    });
    const docType = req.body?.docType || 'LOADING_DOC';
    const fileName = req.body?.fileName || 'document.pdf';
    const att = await prisma.attachment.create({
      data: {
        companyId: req.ctx!.companyId,
        entityType: 'VehicleDispatch',
        entityId: existing.id,
        fileName,
        originalName: fileName,
        mimeType: 'application/pdf',
        sizeBytes: 0,
        storagePath: `uploads/${req.ctx!.companyId}/${fileName}`,
        uploadedById: req.user!.id,
      },
    });

    const history = Array.isArray(existing.trackingHistory) ? [...(existing.trackingHistory as any[])] : [];
    const patch: any = {};
    if (docType === 'LOADING_DOC') {
      patch.loadingDocId = att.id;
      if (['PLANNED', 'PENDING', 'ASSIGNED'].includes(existing.status)) patch.status = 'IN_TRANSIT';
      history.push({ status: patch.status || existing.status, at: new Date().toISOString(), note: `Loading Doc uploaded (${fileName})` });
    } else if (docType === 'DELIVERY_DOC') {
      patch.deliveryDocId = att.id;
      patch.status = 'DELIVERED';
      patch.cycleCompleted = true;
      history.push({ status: 'DELIVERED', at: new Date().toISOString(), note: `Buyer Receiving Doc uploaded (${fileName})` });
    } else {
      patch.weighbridgeSlipId = att.id;
    }
    patch.trackingHistory = history;

    const updated = await prisma.vehicleDispatch.update({ where: { id: existing.id }, data: patch });
    res.status(201).json({ data: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
