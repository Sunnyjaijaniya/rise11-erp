import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, requireCompanyContext, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { createNotification, writeAuditLog } from '../utils/audit';
import { generateDocNumber } from '../utils/docNumber';

const router = Router();
router.use(authenticate, requireCompanyContext);

router.get('/', requirePermission('transfers:read'), async (req, res, next) => {
  try {
    const companyId = req.ctx!.companyId;
    const transfers = await prisma.interCompanyTransfer.findMany({
      where: {
        OR: [{ fromCompanyId: companyId }, { toCompanyId: companyId }],
      },
      include: {
        fromCompany: { select: { id: true, code: true, name: true } },
        fromBranch: { select: { id: true, code: true, name: true } },
        toCompany: { select: { id: true, code: true, name: true } },
        toBranch: { select: { id: true, code: true, name: true } },
        material: { select: { id: true, code: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ data: transfers });
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('transfers:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      toCompanyId: z.string().min(1),
      toBranchId: z.string().min(1),
      transferType: z.enum(['STOCK', 'FUNDS', 'EXPENSE']),
      materialId: z.string().optional().nullable(),
      qty: z.number().positive().optional().nullable(),
      amount: z.number().positive(),
      transferDate: z.string(),
      remarks: z.string().optional(),
    });
    const body = schema.parse(req.body);

    if (body.toCompanyId === req.ctx!.companyId && body.toBranchId === req.ctx!.branchId) {
      throw new AppError('Source and destination company/branch cannot be identical', 400);
    }
    if (body.transferType === 'STOCK' && (!body.materialId || !body.qty)) {
      throw new AppError('Material and quantity are required for stock transfers', 400);
    }

    const transfer = await prisma.$transaction(async (tx) => {
      const docNumber = await generateDocNumber(
        tx,
        req.ctx!.companyId,
        req.ctx!.financialYearId,
        'ICT'
      );

      const created = await tx.interCompanyTransfer.create({
        data: {
          docNumber,
          fromCompanyId: req.ctx!.companyId,
          fromBranchId: req.ctx!.branchId,
          toCompanyId: body.toCompanyId,
          toBranchId: body.toBranchId,
          financialYearId: req.ctx!.financialYearId,
          transferType: body.transferType,
          materialId: body.materialId || null,
          qty: body.qty ?? null,
          amount: body.amount,
          transferDate: new Date(`${body.transferDate}T00:00:00+05:30`),
          remarks: body.remarks,
          status: 'PENDING_APPROVAL',
          approvalStatus: 'PENDING_APPROVAL',
          createdById: req.user!.id,
        },
        include: {
          fromCompany: true,
          toCompany: true,
          material: true,
        },
      });

      await writeAuditLog(tx, {
        companyId: req.ctx!.companyId,
        branchId: req.ctx!.branchId,
        financialYearId: req.ctx!.financialYearId,
        userId: req.user!.id,
        entityType: 'InterCompanyTransfer',
        entityId: created.id,
        action: 'CREATE',
        afterData: { docNumber, transferType: body.transferType, amount: body.amount },
        ipAddress: req.ip,
      });

      await createNotification(tx, {
        companyId: body.toCompanyId,
        title: `Incoming Inter-Company Transfer ${docNumber}`,
        message: `${created.fromCompany.name} initiated a ${body.transferType} transfer (${docNumber}) for ₹${body.amount.toLocaleString('en-IN')}.`,
        type: 'INFO',
        entityType: 'InterCompanyTransfer',
        entityId: created.id,
      });

      return created;
    });

    res.status(201).json({ data: transfer });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/approve', requirePermission('transfers:approve'), async (req, res, next) => {
  try {
    const updated = await prisma.$transaction(async (tx) => {
      const ict = await tx.interCompanyTransfer.findFirstOrThrow({
        where: {
          id: req.params.id,
          OR: [{ fromCompanyId: req.ctx!.companyId }, { toCompanyId: req.ctx!.companyId }],
        },
        include: { material: { include: { unit: true } } },
      });

      if (ict.status === 'COMPLETED') {
        throw new AppError('Transfer is already completed', 400);
      }

      if (ict.transferType === 'STOCK' && ict.materialId && ict.qty) {
        const qty = Number(ict.qty);
        const fromMat = await tx.material.findUniqueOrThrow({ where: { id: ict.materialId } });
        if (Number(fromMat.currentStock) < qty) {
          throw new AppError('Insufficient stock in source company for transfer', 400);
        }

        const fromNewBal = Number(fromMat.currentStock) - qty;
        await tx.material.update({
          where: { id: fromMat.id },
          data: { currentStock: fromNewBal },
        });

        await tx.stockLedger.create({
          data: {
            companyId: ict.fromCompanyId,
            branchId: ict.fromBranchId,
            financialYearId: ict.financialYearId,
            materialId: fromMat.id,
            movementType: 'TRANSFER_OUT',
            referenceType: 'ICT',
            referenceId: ict.id,
            referenceDocNo: ict.docNumber,
            qtyIn: 0,
            qtyOut: qty,
            balanceAfter: fromNewBal,
            rate: fromMat.defaultPurchaseRate,
            valueAmount: ict.amount,
            movementDate: ict.transferDate,
            createdById: req.user!.id,
          },
        });

        // Match or create material in destination company
        let toMat = await tx.material.findFirst({
          where: { companyId: ict.toCompanyId, code: fromMat.code },
        });
        if (!toMat) {
          let toUnit = await tx.materialUnit.findFirst({
            where: { companyId: ict.toCompanyId, code: ict.material?.unit.code || 'MT' },
          });
          if (!toUnit) {
            toUnit = await tx.materialUnit.create({
              data: {
                companyId: ict.toCompanyId,
                code: ict.material?.unit.code || 'MT',
                name: ict.material?.unit.name || 'Metric Ton',
              },
            });
          }
          toMat = await tx.material.create({
            data: {
              companyId: ict.toCompanyId,
              code: fromMat.code,
              name: fromMat.name,
              category: fromMat.category,
              hsnCode: fromMat.hsnCode,
              unitId: toUnit.id,
              defaultPurchaseRate: fromMat.defaultPurchaseRate,
              defaultSaleRate: fromMat.defaultSaleRate,
              gstPercent: fromMat.gstPercent,
              minStock: fromMat.minStock,
              currentStock: 0,
            },
          });
        }

        const toNewBal = Number(toMat.currentStock) + qty;
        await tx.material.update({
          where: { id: toMat.id },
          data: { currentStock: toNewBal },
        });

        const toFy = await tx.financialYear.findFirst({
          where: { companyId: ict.toCompanyId, isActive: true },
        });
        if (toFy) {
          await tx.stockLedger.create({
            data: {
              companyId: ict.toCompanyId,
              branchId: ict.toBranchId,
              financialYearId: toFy.id,
              materialId: toMat.id,
              movementType: 'TRANSFER_IN',
              referenceType: 'ICT',
              referenceId: ict.id,
              referenceDocNo: ict.docNumber,
              qtyIn: qty,
              qtyOut: 0,
              balanceAfter: toNewBal,
              rate: toMat.defaultPurchaseRate,
              valueAmount: ict.amount,
              movementDate: ict.transferDate,
              createdById: req.user!.id,
            },
          });
        }
      }

      // Create linked inter-company accounting LedgerEntry records in BOTH companies
      const toFy = await tx.financialYear.findFirst({
        where: { companyId: ict.toCompanyId, isActive: true },
      });

      await tx.ledgerEntry.create({
        data: {
          companyId: ict.fromCompanyId,
          branchId: ict.fromBranchId,
          financialYearId: ict.financialYearId,
          partyType: 'CLIENT',
          partyId: ict.toCompanyId,
          referenceType: 'ICT',
          referenceId: ict.id,
          referenceDocNo: ict.docNumber,
          direction: 'DEBIT',
          amount: ict.amount,
          description: `Inter-company ${ict.transferType} transfer to ${ict.toCompanyId}`,
          entryDate: ict.transferDate,
          createdById: req.user!.id,
        },
      });

      if (toFy) {
        await tx.ledgerEntry.create({
          data: {
            companyId: ict.toCompanyId,
            branchId: ict.toBranchId,
            financialYearId: toFy.id,
            partyType: 'VENDOR',
            partyId: ict.fromCompanyId,
            referenceType: 'ICT',
            referenceId: ict.id,
            referenceDocNo: ict.docNumber,
            direction: 'CREDIT',
            amount: ict.amount,
            description: `Inter-company ${ict.transferType} transfer from ${ict.fromCompanyId}`,
            entryDate: ict.transferDate,
            createdById: req.user!.id,
          },
        });
      }

      const completed = await tx.interCompanyTransfer.update({
        where: { id: ict.id },
        data: {
          status: 'COMPLETED',
          approvalStatus: 'APPROVED',
          approvedById: req.user!.id,
          approvedAt: new Date(),
        },
      });

      await writeAuditLog(tx, {
        companyId: ict.fromCompanyId,
        branchId: ict.fromBranchId,
        financialYearId: ict.financialYearId,
        userId: req.user!.id,
        entityType: 'InterCompanyTransfer',
        entityId: ict.id,
        action: 'APPROVE',
        afterData: { status: 'COMPLETED' },
        ipAddress: req.ip,
      });

      return completed;
    });

    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
