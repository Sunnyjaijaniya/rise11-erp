import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, requireCompanyContext, requirePermission } from '../middleware/auth';
import { upload } from '../middleware/upload';
import { AppError } from '../middleware/errorHandler';
import { createNotification, writeAuditLog } from '../utils/audit';
import { generateDocNumber } from '../utils/docNumber';
import { paginatedResponse, parsePagination } from '../utils/pagination';
import { sendGrnPdf } from '../utils/pdfExport';

const router = Router();
router.use(authenticate, requireCompanyContext);

const createGrnSchema = z.object({
  grnType: z.enum(['MATERIAL', 'SERVICE']).default('MATERIAL'),
  procurementMode: z.enum(['DIRECT_CRUSHER', 'TRANSPORTER_SOURCED']).default('DIRECT_CRUSHER'),
  purchaseOrderId: z.string().optional().nullable(),
  salesOrderId: z.string().optional().nullable(),
  dispatchId: z.string().optional().nullable(),
  vendorId: z.string().optional().nullable(),
  transporterId: z.string().optional().nullable(),
  clientId: z.string().optional().nullable(),
  grnDate: z.string(),
  challanNo: z.string().optional(),
  challanQty: z.number().nonnegative().default(0),
  weighbridgeGross: z.number().nonnegative().default(0),
  weighbridgeTare: z.number().nonnegative().default(0),
  serviceApprovedFreight: z.number().nonnegative().default(0),
  freightAmount: z.number().nonnegative().default(0),
  serviceExtraCharges: z.number().nonnegative().default(0),
  deductionAmount: z.number().nonnegative().default(0),
  deductionReason: z.string().optional(),
  clientBillAmount: z.number().nonnegative().default(0),
  remarks: z.string().optional(),
  items: z
    .array(
      z.object({
        materialId: z.string().min(1),
        unitId: z.string().min(1),
        orderedQty: z.number().nonnegative().default(0),
        challanQty: z.number().nonnegative().default(0),
        receivedQty: z.number().nonnegative(),
        rate: z.number().nonnegative(),
        gstPercent: z.number().min(0).max(28).default(5),
      })
    )
    .default([]),
});

router.get('/', requirePermission('grn:read'), async (req, res, next) => {
  try {
    const { page, limit, skip, search, fromDate, toDate } = parsePagination(req);
    const grnType = typeof req.query.grnType === 'string' && req.query.grnType !== 'ALL'
      ? (req.query.grnType as 'MATERIAL' | 'SERVICE')
      : undefined;
    const verificationStatus = typeof req.query.verificationStatus === 'string' && req.query.verificationStatus !== 'ALL'
      ? (req.query.verificationStatus as 'UNVERIFIED' | 'VERIFIED' | 'DISPUTED')
      : undefined;

    const where = {
      companyId: req.ctx!.companyId,
      financialYearId: req.ctx!.financialYearId,
      ...(grnType ? { grnType } : {}),
      ...(verificationStatus ? { verificationStatus } : {}),
      ...(fromDate || toDate
        ? {
            grnDate: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { docNumber: { contains: search, mode: 'insensitive' as const } },
              { challanNo: { contains: search, mode: 'insensitive' as const } },
              { vendor: { name: { contains: search, mode: 'insensitive' as const } } },
              { transporter: { name: { contains: search, mode: 'insensitive' as const } } },
              { client: { name: { contains: search, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.gRN.findMany({
        where,
        include: {
          vendor: { select: { id: true, name: true, code: true } },
          transporter: { select: { id: true, name: true, code: true } },
          client: { select: { id: true, name: true, code: true } },
          purchaseOrder: { select: { id: true, docNumber: true } },
          salesOrder: { select: { id: true, docNumber: true } },
          dispatch: { select: { id: true, docNumber: true } },
          items: { include: { material: true, unit: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.gRN.count({ where }),
    ]);

    res.json(paginatedResponse(rows, total, page, limit));
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requirePermission('grn:read'), async (req, res, next) => {
  try {
    const grn = await prisma.gRN.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
      include: {
        vendor: true,
        transporter: true,
        client: true,
        purchaseOrder: true,
        salesOrder: true,
        dispatch: { include: { vehicle: true } },
        items: { include: { material: true, unit: true } },
        reconciliations: true,
      },
    });

    const attachments = await prisma.attachment.findMany({
      where: { companyId: req.ctx!.companyId, entityType: 'GRN', entityId: grn.id },
    });

    res.json({ data: { ...grn, attachments } });
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('grn:create'), async (req, res, next) => {
  try {
    const body = createGrnSchema.parse(req.body);

    const grn = await prisma.$transaction(async (tx) => {
      // Prevent duplicate GRN of the same type for the same dispatch
      if (body.dispatchId) {
        const dup = await tx.gRN.findFirst({
          where: {
            companyId: req.ctx!.companyId,
            dispatchId: body.dispatchId,
            grnType: body.grnType,
            approvalStatus: { not: 'CANCELLED' },
          },
        });
        if (dup) {
          throw new AppError(`A ${body.grnType} GRN (${dup.docNumber}) already exists for this dispatch`, 409);
        }
      }

      const docNumber = await generateDocNumber(
        tx,
        req.ctx!.companyId,
        req.ctx!.financialYearId,
        body.grnType === 'SERVICE' ? 'SGRN' : 'GRN'
      );

      const weighbridgeNet =
        body.weighbridgeGross > 0 && body.weighbridgeGross >= body.weighbridgeTare
          ? Number((body.weighbridgeGross - body.weighbridgeTare).toFixed(3))
          : body.items.reduce((acc, i) => acc + i.receivedQty, 0);

      const shortageQty = body.challanQty > weighbridgeNet
        ? Number((body.challanQty - weighbridgeNet).toFixed(3))
        : 0;
      const excessQty = weighbridgeNet > body.challanQty && body.challanQty > 0
        ? Number((weighbridgeNet - body.challanQty).toFixed(3))
        : 0;

      let materialAmount = 0;
      let gstAmount = 0;
      const itemRows = body.items.map((item) => {
        const base = item.receivedQty * item.rate;
        const gst = (base * item.gstPercent) / 100;
        materialAmount += base;
        gstAmount += gst;
        const itemShortage = item.challanQty > item.receivedQty ? item.challanQty - item.receivedQty : 0;
        const itemExcess = item.receivedQty > item.challanQty && item.challanQty > 0 ? item.receivedQty - item.challanQty : 0;
        return {
          materialId: item.materialId,
          unitId: item.unitId,
          orderedQty: item.orderedQty,
          challanQty: item.challanQty,
          receivedQty: item.receivedQty,
          shortageQty: Number(itemShortage.toFixed(3)),
          excessQty: Number(itemExcess.toFixed(3)),
          rate: item.rate,
          gstPercent: item.gstPercent,
          lineAmount: Number((base + gst).toFixed(2)),
        };
      });

      const netPayableAmount = Math.max(
        0,
        Number(
          (
            materialAmount +
            body.freightAmount +
            body.serviceExtraCharges +
            gstAmount -
            body.deductionAmount
          ).toFixed(2)
        )
      );

      const created = await tx.gRN.create({
        data: {
          docNumber,
          companyId: req.ctx!.companyId,
          branchId: req.ctx!.branchId,
          financialYearId: req.ctx!.financialYearId,
          grnType: body.grnType,
          procurementMode: body.procurementMode,
          verificationStatus: 'UNVERIFIED',
          approvalStatus: 'PENDING_APPROVAL',
          purchaseOrderId: body.purchaseOrderId || null,
          salesOrderId: body.salesOrderId || null,
          dispatchId: body.dispatchId || null,
          vendorId: body.vendorId || null,
          transporterId: body.transporterId || null,
          clientId: body.clientId || null,
          grnDate: new Date(`${body.grnDate}T00:00:00+05:30`),
          challanNo: body.challanNo,
          challanQty: body.challanQty,
          weighbridgeGross: body.weighbridgeGross,
          weighbridgeTare: body.weighbridgeTare,
          weighbridgeNet,
          shortageQty,
          excessQty,
          materialAmount: Number(materialAmount.toFixed(2)),
          serviceApprovedFreight: Number(body.serviceApprovedFreight.toFixed(2)),
          freightAmount: Number(body.freightAmount.toFixed(2)),
          serviceExtraCharges: Number(body.serviceExtraCharges.toFixed(2)),
          gstAmount: Number(gstAmount.toFixed(2)),
          deductionAmount: Number(body.deductionAmount.toFixed(2)),
          deductionReason: body.deductionReason,
          netPayableAmount,
          clientBillAmount: Number(body.clientBillAmount.toFixed(2)),
          remarks: body.remarks,
          createdById: req.user!.id,
          items: itemRows.length > 0 ? { create: itemRows } : undefined,
        },
        include: { items: { include: { material: true, unit: true } } },
      });

      await writeAuditLog(tx, {
        companyId: req.ctx!.companyId,
        branchId: req.ctx!.branchId,
        financialYearId: req.ctx!.financialYearId,
        userId: req.user!.id,
        entityType: 'GRN',
        entityId: created.id,
        action: 'CREATE',
        afterData: { docNumber, grnType: created.grnType, verificationStatus: 'UNVERIFIED' },
        ipAddress: req.ip,
      });

      await createNotification(tx, {
        companyId: req.ctx!.companyId,
        title: `GRN ${docNumber} pending verification`,
        message: `${created.grnType} GRN ${docNumber} created and awaiting verification.`,
        type: 'WARNING',
        entityType: 'GRN',
        entityId: created.id,
      });

      return created;
    });

    res.status(201).json({ data: grn });
  } catch (err) {
    next(err);
  }
});

// Verify GRN: atomically posts StockLedger, LedgerEntry (Payables/Receivables), and Reconciliation
router.post('/:id/verify', requirePermission('grn:verify'), async (req, res, next) => {
  try {
    const schema = z.object({
      deductionAmount: z.number().nonnegative().optional(),
      deductionReason: z.string().optional(),
      remarks: z.string().optional(),
    });
    const body = schema.parse(req.body || {});

    const verified = await prisma.$transaction(async (tx) => {
      const grn = await tx.gRN.findFirstOrThrow({
        where: { id: req.params.id, companyId: req.ctx!.companyId },
        include: { items: true },
      });

      if (grn.verificationStatus === 'VERIFIED') {
        throw new AppError('GRN is already verified', 400);
      }

      const finalDeduction = body.deductionAmount !== undefined
        ? body.deductionAmount
        : Number(grn.deductionAmount);
      const finalNetPayable = Math.max(
        0,
        Number(
          (
            Number(grn.materialAmount) +
            Number(grn.freightAmount) +
            Number(grn.gstAmount) -
            finalDeduction
          ).toFixed(2)
        )
      );

      const updatedGrn = await tx.gRN.update({
        where: { id: grn.id },
        data: {
          verificationStatus: 'VERIFIED',
          approvalStatus: 'APPROVED',
          verifiedById: req.user!.id,
          verifiedAt: new Date(),
          approvedById: req.user!.id,
          approvedAt: new Date(),
          deductionAmount: finalDeduction,
          deductionReason: body.deductionReason ?? grn.deductionReason,
          netPayableAmount: finalNetPayable,
          remarks: body.remarks ? `${grn.remarks || ''}\n[VERIFIED]: ${body.remarks}`.trim() : grn.remarks,
        },
      });

      // 1. Stock Ledger & PO/SO qty updates for MATERIAL GRN
      if (grn.grnType === 'MATERIAL') {
        const isDirectToSite = Boolean(grn.salesOrderId);

        for (const item of grn.items) {
          const material = await tx.material.findUniqueOrThrow({ where: { id: item.materialId } });
          const qty = Number(item.receivedQty);
          const currentStock = Number(material.currentStock);

          // Record GRN_IN
          const stockAfterIn = currentStock + qty;
          await tx.stockLedger.create({
            data: {
              companyId: grn.companyId,
              branchId: grn.branchId,
              financialYearId: grn.financialYearId,
              materialId: item.materialId,
              movementType: isDirectToSite ? 'DIRECT_IN' : 'GRN_IN',
              referenceType: 'GRN',
              referenceId: grn.id,
              referenceDocNo: grn.docNumber,
              qtyIn: qty,
              qtyOut: 0,
              balanceAfter: stockAfterIn,
              rate: item.rate,
              valueAmount: Number((qty * Number(item.rate)).toFixed(2)),
              movementDate: grn.grnDate,
              createdById: req.user!.id,
            },
          });

          if (isDirectToSite) {
            // Direct crusher/transporter-sourced delivery to buyer site: immediately record DIRECT_OUT
            await tx.stockLedger.create({
              data: {
                companyId: grn.companyId,
                branchId: grn.branchId,
                financialYearId: grn.financialYearId,
                materialId: item.materialId,
                movementType: 'DIRECT_OUT',
                referenceType: 'GRN',
                referenceId: grn.id,
                referenceDocNo: grn.docNumber,
                qtyIn: 0,
                qtyOut: qty,
                balanceAfter: currentStock,
                rate: item.rate,
                valueAmount: Number((qty * Number(item.rate)).toFixed(2)),
                movementDate: grn.grnDate,
                createdById: req.user!.id,
              },
            });
          } else {
            await tx.material.update({
              where: { id: item.materialId },
              data: { currentStock: stockAfterIn },
            });
          }

          // Update PO receivedQty if linked
          if (grn.purchaseOrderId) {
            const poItem = await tx.purchaseOrderItem.findFirst({
              where: { purchaseOrderId: grn.purchaseOrderId, materialId: item.materialId },
            });
            if (poItem) {
              await tx.purchaseOrderItem.update({
                where: { id: poItem.id },
                data: { receivedQty: { increment: qty } },
              });
            }
          }

          // Update SO deliveredQty if linked
          if (grn.salesOrderId) {
            const soItem = await tx.salesOrderItem.findFirst({
              where: { salesOrderId: grn.salesOrderId, materialId: item.materialId },
            });
            if (soItem) {
              await tx.salesOrderItem.update({
                where: { id: soItem.id },
                data: { deliveredQty: { increment: qty } },
              });
            }
          }
        }
      }

      // 2. Transaction-safe Accounting Ledger Entries
      const materialPlusGst = Number(grn.materialAmount) + Number(grn.gstAmount);
      const freightAmt = Number(grn.freightAmount);

      if (grn.procurementMode === 'DIRECT_CRUSHER') {
        // Payable to Crusher/Vendor for material
        if (grn.vendorId && materialPlusGst > 0) {
          const vendorCredit = Math.max(0, materialPlusGst - finalDeduction);
          await tx.ledgerEntry.create({
            data: {
              companyId: grn.companyId,
              branchId: grn.branchId,
              financialYearId: grn.financialYearId,
              partyType: 'VENDOR',
              partyId: grn.vendorId,
              referenceType: 'GRN',
              referenceId: grn.id,
              referenceDocNo: grn.docNumber,
              direction: 'CREDIT',
              amount: vendorCredit,
              description: `Material supply against ${grn.docNumber} (Direct Crusher)`,
              entryDate: grn.grnDate,
              createdById: req.user!.id,
            },
          });
        }
        // Payable to External Transporter for freight
        if (grn.transporterId && freightAmt > 0) {
          await tx.ledgerEntry.create({
            data: {
              companyId: grn.companyId,
              branchId: grn.branchId,
              financialYearId: grn.financialYearId,
              partyType: 'TRANSPORTER',
              partyId: grn.transporterId,
              referenceType: 'GRN',
              referenceId: grn.id,
              referenceDocNo: grn.docNumber,
              direction: 'CREDIT',
              amount: freightAmt,
              description: `Freight charges against ${grn.docNumber}`,
              entryDate: grn.grnDate,
              createdById: req.user!.id,
            },
          });
        }
      } else {
        // TRANSPORTER_SOURCED: Transporter purchased from crusher & supplied Raise 11
        if (grn.transporterId && finalNetPayable > 0) {
          await tx.ledgerEntry.create({
            data: {
              companyId: grn.companyId,
              branchId: grn.branchId,
              financialYearId: grn.financialYearId,
              partyType: 'TRANSPORTER',
              partyId: grn.transporterId,
              referenceType: 'GRN',
              referenceId: grn.id,
              referenceDocNo: grn.docNumber,
              direction: 'CREDIT',
              amount: finalNetPayable,
              description: `Transporter-sourced supply & freight against ${grn.docNumber}`,
              entryDate: grn.grnDate,
              createdById: req.user!.id,
            },
          });
        }
      }

      // Client Receivable if delivered against Sales Order / Client
      if (grn.clientId && Number(grn.clientBillAmount) > 0) {
        await tx.ledgerEntry.create({
          data: {
            companyId: grn.companyId,
            branchId: grn.branchId,
            financialYearId: grn.financialYearId,
            partyType: 'CLIENT',
            partyId: grn.clientId,
            referenceType: 'GRN',
            referenceId: grn.id,
            referenceDocNo: grn.docNumber,
            direction: 'DEBIT',
            amount: Number(grn.clientBillAmount),
            description: `Material delivery billed against ${grn.docNumber}`,
            entryDate: grn.grnDate,
            createdById: req.user!.id,
          },
        });
      }

      // 3. Reconciliation record if shortage/excess/deduction exists
      const varianceQty = Number(grn.weighbridgeNet) - Number(grn.challanQty);
      if (Number(grn.shortageQty) > 0 || Number(grn.excessQty) > 0 || finalDeduction > 0) {
        const partyType = grn.procurementMode === 'TRANSPORTER_SOURCED' ? 'TRANSPORTER' : 'VENDOR';
        const partyId = partyType === 'TRANSPORTER'
          ? (grn.transporterId || grn.vendorId || 'UNKNOWN')
          : (grn.vendorId || grn.transporterId || 'UNKNOWN');

        await tx.reconciliation.create({
          data: {
            companyId: grn.companyId,
            branchId: grn.branchId,
            financialYearId: grn.financialYearId,
            grnId: grn.id,
            partyType,
            partyId,
            challanQty: grn.challanQty,
            weighbridgeQty: grn.weighbridgeNet,
            varianceQty,
            varianceAmount: finalDeduction,
            deductionAmount: finalDeduction,
            status: finalDeduction > 0 ? 'ADJUSTED' : 'OPEN',
          },
        });
      }

      // Mark dispatch completed if linked
      if (grn.dispatchId) {
        await tx.vehicleDispatch.update({
          where: { id: grn.dispatchId },
          data: { status: 'COMPLETED', unloadedWeight: grn.weighbridgeNet },
        });
      }

      await writeAuditLog(tx, {
        companyId: grn.companyId,
        branchId: grn.branchId,
        financialYearId: grn.financialYearId,
        userId: req.user!.id,
        entityType: 'GRN',
        entityId: grn.id,
        action: 'VERIFY',
        beforeData: { verificationStatus: grn.verificationStatus },
        afterData: { verificationStatus: 'VERIFIED', netPayableAmount: finalNetPayable },
        ipAddress: req.ip,
      });

      return updatedGrn;
    });

    res.json({ data: verified });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/dispute', requirePermission('grn:verify'), async (req, res, next) => {
  try {
    const schema = z.object({ reason: z.string().min(3) });
    const { reason } = schema.parse(req.body);
    const existing = await prisma.gRN.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
    });
    const updated = await prisma.gRN.update({
      where: { id: existing.id },
      data: {
        verificationStatus: 'DISPUTED',
        remarks: `${existing.remarks || ''}\n[DISPUTED]: ${reason}`.trim(),
      },
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/attachments',
  requirePermission('grn:create'),
  upload.single('file'),
  async (req, res, next) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'File is required' });
        return;
      }
      const existing = await prisma.gRN.findFirstOrThrow({
        where: { id: req.params.id, companyId: req.ctx!.companyId },
      });
      const attachment = await prisma.attachment.create({
        data: {
          companyId: req.ctx!.companyId,
          entityType: 'GRN',
          entityId: existing.id,
          fileName: req.file.filename,
          originalName: req.file.originalname,
          mimeType: req.file.mimetype,
          sizeBytes: req.file.size,
          storagePath: req.file.path,
          uploadedById: req.user!.id,
        },
      });
      res.status(201).json({ data: attachment });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/:id/pdf', requirePermission('grn:read'), async (req, res, next) => {
  try {
    const grn = await prisma.gRN.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
      include: { company: true, branch: true, items: { include: { material: true, unit: true } } },
    });
    sendGrnPdf(res, grn);
  } catch (err) {
    next(err);
  }
});

export default router;
