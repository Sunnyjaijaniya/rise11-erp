import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, requireCompanyContext, requirePermission } from '../middleware/auth';
import { writeAuditLog } from '../utils/audit';
import { generateDocNumber } from '../utils/docNumber';
import { paginatedResponse, parsePagination } from '../utils/pagination';
import { sendExcelWorkbook } from '../utils/excelExport';
import { sendPartyLedgerPdf, sendPaymentAdvicePdf } from '../utils/pdfExport';

const router = Router();
router.use(authenticate, requireCompanyContext);

// Invoices (Receivables & Payables)
router.get('/invoices', requirePermission('accounting:read'), async (req, res, next) => {
  try {
    const { page, limit, skip, search } = parsePagination(req);
    const invoiceType = typeof req.query.invoiceType === 'string' && req.query.invoiceType !== 'ALL'
      ? (req.query.invoiceType as 'PURCHASE_INVOICE' | 'SALES_INVOICE')
      : undefined;
    const paymentStatus = typeof req.query.paymentStatus === 'string' && req.query.paymentStatus !== 'ALL'
      ? (req.query.paymentStatus as any)
      : undefined;

    const where = {
      companyId: req.ctx!.companyId,
      ...(invoiceType ? { invoiceType } : {}),
      ...(paymentStatus ? { paymentStatus } : {}),
      ...(search
        ? {
            OR: [
              { docNumber: { contains: search, mode: 'insensitive' as const } },
              { partyInvoiceNo: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.invoice.findMany({ where, orderBy: { invoiceDate: 'desc' }, skip, take: limit }),
      prisma.invoice.count({ where }),
    ]);

    res.json(paginatedResponse(rows, total, page, limit));
  } catch (err) {
    next(err);
  }
});

// Party Ledger PDF (PostgreSQL)
router.get('/ledger/pdf', requirePermission('accounting:read'), async (req, res, next) => {
  try {
    const companyId = req.ctx!.companyId;
    const partyType = typeof req.query.partyType === 'string' && req.query.partyType !== 'ALL'
      ? (req.query.partyType as 'CLIENT' | 'VENDOR' | 'TRANSPORTER')
      : undefined;
    const partyId = typeof req.query.partyId === 'string' && req.query.partyId !== 'ALL'
      ? req.query.partyId
      : undefined;

    const [company, entries] = await Promise.all([
      prisma.company.findUniqueOrThrow({ where: { id: companyId } }),
      prisma.ledgerEntry.findMany({
        where: { companyId, ...(partyType ? { partyType } : {}), ...(partyId ? { partyId } : {}) },
        orderBy: { entryDate: 'asc' },
      }),
    ]);

    const totalDebit = entries.filter((e) => e.direction === 'DEBIT').reduce((s, e) => s + Number(e.amount), 0);
    const totalCredit = entries.filter((e) => e.direction === 'CREDIT').reduce((s, e) => s + Number(e.amount), 0);
    const closingBalance = partyType === 'CLIENT' ? totalDebit - totalCredit : totalCredit - totalDebit;

    sendPartyLedgerPdf(res, {
      company,
      partyName: partyId || 'All Parties',
      partyType: partyType || 'ALL',
      totalDebit,
      totalCredit,
      closingBalance,
      entries,
    });
  } catch (err) {
    next(err);
  }
});

// FIFO Vendor / Transporter Payment Settlement (PostgreSQL Transaction)
router.post('/payments/fifo', requirePermission('accounting:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      partyType: z.enum(['VENDOR', 'TRANSPORTER']),
      partyId: z.string().min(1),
      paymentMode: z.enum(['NEFT', 'RTGS', 'IMPS', 'UPI', 'CHEQUE', 'CASH', 'BANK_TRANSFER']).default('NEFT'),
      paymentDate: z.string(),
      amount: z.number().positive(),
      tdsAmount: z.number().nonnegative().default(0),
      referenceNo: z.string().optional(),
      remarks: z.string().optional(),
    });
    const body = schema.parse(req.body);

    const created = await prisma.$transaction(async (tx) => {
      let remaining = body.amount;
      const eligibleGrns = await tx.gRN.findMany({
        where: {
          companyId: req.ctx!.companyId,
          verificationStatus: 'VERIFIED',
          isPaymentHeld: false,
          ...(body.partyType === 'VENDOR' ? { vendorId: body.partyId } : { transporterId: body.partyId }),
        },
        orderBy: { grnDate: 'asc' },
      });

      const fifoAllocations: { grnId: string; docNumber: string; date: Date; settledAmount: number }[] = [];
      for (const g of eligibleGrns) {
        if (remaining <= 0) break;
        const due = Number(g.netPayableAmount) - Number(g.paidAmount);
        if (due <= 0) continue;
        const settle = Math.min(remaining, due);
        await tx.gRN.update({
          where: { id: g.id },
          data: { paidAmount: Number(g.paidAmount) + settle },
        });
        remaining -= settle;
        fifoAllocations.push({ grnId: g.id, docNumber: g.docNumber, date: g.grnDate, settledAmount: settle });
      }

      const docNumber = await generateDocNumber(tx, req.ctx!.companyId, req.ctx!.financialYearId, 'PAY');
      const pDate = new Date(`${body.paymentDate}T00:00:00+05:30`);
      const payment = await tx.payment.create({
        data: {
          docNumber,
          companyId: req.ctx!.companyId,
          branchId: req.ctx!.branchId,
          financialYearId: req.ctx!.financialYearId,
          paymentType: 'PAYMENT',
          partyType: body.partyType,
          partyId: body.partyId,
          paymentMode: body.paymentMode,
          paymentDate: pDate,
          amount: body.amount,
          tdsAmount: body.tdsAmount,
          netAmount: Number((body.amount - body.tdsAmount).toFixed(2)),
          isFifo: true,
          fifoAllocations,
          referenceNo: body.referenceNo,
          remarks: body.remarks,
          createdById: req.user!.id,
          approvedById: req.user!.id,
          approvedAt: new Date(),
        },
      });

      await tx.ledgerEntry.create({
        data: {
          companyId: req.ctx!.companyId,
          branchId: req.ctx!.branchId,
          financialYearId: req.ctx!.financialYearId,
          partyType: body.partyType,
          partyId: body.partyId,
          referenceType: 'PAYMENT',
          referenceId: payment.id,
          referenceDocNo: docNumber,
          direction: 'DEBIT',
          amount: body.amount,
          description: `FIFO Payment (${fifoAllocations.length} GRNs settled)`,
          entryDate: pDate,
          createdById: req.user!.id,
        },
      });

      return payment;
    });

    res.status(201).json({ data: created });
  } catch (err) {
    next(err);
  }
});

// Hold / Release GRN Payment (Restricted Permission)
router.post('/grns/:id/hold', requirePermission('accounting:approve'), async (req, res, next) => {
  try {
    const schema = z.object({
      hold: z.boolean(),
      heldAmount: z.number().nonnegative().optional(),
      reason: z.string().optional(),
    });
    const body = schema.parse(req.body);
    const existing = await prisma.gRN.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
    });
    const updated = await prisma.gRN.update({
      where: { id: existing.id },
      data: {
        isPaymentHeld: body.hold,
        heldAmount: body.hold ? (body.heldAmount ?? existing.netPayableAmount) : 0,
        holdReason: body.hold ? (body.reason || 'Payment held by authorized user') : null,
      },
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

// Payment Advice PDF
router.get('/payments/:id/advice.pdf', requirePermission('accounting:read'), async (req, res, next) => {
  try {
    const payment = await prisma.payment.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
      include: { company: true },
    });
    sendPaymentAdvicePdf(res, payment);
  } catch (err) {
    next(err);
  }
});

router.post('/invoices', requirePermission('accounting:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      invoiceType: z.enum(['PURCHASE_INVOICE', 'SALES_INVOICE']),
      partyType: z.enum(['CLIENT', 'VENDOR', 'TRANSPORTER']),
      partyId: z.string().min(1),
      partyInvoiceNo: z.string().optional(),
      invoiceDate: z.string(),
      dueDate: z.string(),
      subtotal: z.number().nonnegative(),
      gstAmount: z.number().nonnegative().default(0),
      remarks: z.string().optional(),
    });
    const body = schema.parse(req.body);
    const totalAmount = Number((body.subtotal + body.gstAmount).toFixed(2));

    const invoice = await prisma.$transaction(async (tx) => {
      const docNumber = await generateDocNumber(tx, req.ctx!.companyId, req.ctx!.financialYearId, 'INV');
      const created = await tx.invoice.create({
        data: {
          docNumber,
          companyId: req.ctx!.companyId,
          branchId: req.ctx!.branchId,
          financialYearId: req.ctx!.financialYearId,
          invoiceType: body.invoiceType,
          partyType: body.partyType,
          partyId: body.partyId,
          partyInvoiceNo: body.partyInvoiceNo,
          invoiceDate: new Date(`${body.invoiceDate}T00:00:00+05:30`),
          dueDate: new Date(`${body.dueDate}T00:00:00+05:30`),
          subtotal: body.subtotal,
          gstAmount: body.gstAmount,
          totalAmount,
          outstandingAmount: totalAmount,
          paymentStatus: new Date(`${body.dueDate}T00:00:00+05:30`) < new Date() ? 'OVERDUE' : 'DUE',
          remarks: body.remarks,
          createdById: req.user!.id,
        },
      });

      await writeAuditLog(tx, {
        companyId: req.ctx!.companyId,
        branchId: req.ctx!.branchId,
        financialYearId: req.ctx!.financialYearId,
        userId: req.user!.id,
        entityType: 'Invoice',
        entityId: created.id,
        action: 'CREATE',
        afterData: { docNumber, totalAmount },
        ipAddress: req.ip,
      });

      return created;
    });

    res.status(201).json({ data: invoice });
  } catch (err) {
    next(err);
  }
});

// Credit / Debit Notes & Returns
router.get('/notes', requirePermission('accounting:read'), async (req, res, next) => {
  try {
    const notes = await prisma.creditDebitNote.findMany({
      where: { companyId: req.ctx!.companyId },
      orderBy: { noteDate: 'desc' },
    });
    res.json({ data: notes });
  } catch (err) {
    next(err);
  }
});

router.post('/notes', requirePermission('accounting:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      noteType: z.enum(['CREDIT_NOTE', 'DEBIT_NOTE', 'PURCHASE_RETURN', 'SALES_RETURN']),
      partyType: z.enum(['CLIENT', 'VENDOR', 'TRANSPORTER']),
      partyId: z.string().min(1),
      noteDate: z.string(),
      amount: z.number().positive(),
      reason: z.string().min(3),
    });
    const body = schema.parse(req.body);

    const note = await prisma.$transaction(async (tx) => {
      const docType = body.noteType === 'CREDIT_NOTE' || body.noteType === 'SALES_RETURN' ? 'CN' : 'DN';
      const docNumber = await generateDocNumber(tx, req.ctx!.companyId, req.ctx!.financialYearId, docType);
      const nDate = new Date(`${body.noteDate}T00:00:00+05:30`);

      const created = await tx.creditDebitNote.create({
        data: {
          docNumber,
          companyId: req.ctx!.companyId,
          branchId: req.ctx!.branchId,
          financialYearId: req.ctx!.financialYearId,
          noteType: body.noteType,
          partyType: body.partyType,
          partyId: body.partyId,
          noteDate: nDate,
          amount: body.amount,
          reason: body.reason,
          createdById: req.user!.id,
        },
      });

      const direction = body.noteType === 'CREDIT_NOTE' || body.noteType === 'SALES_RETURN' ? 'CREDIT' : 'DEBIT';
      await tx.ledgerEntry.create({
        data: {
          companyId: req.ctx!.companyId,
          branchId: req.ctx!.branchId,
          financialYearId: req.ctx!.financialYearId,
          partyType: body.partyType,
          partyId: body.partyId,
          referenceType: body.noteType,
          referenceId: created.id,
          referenceDocNo: docNumber,
          direction,
          amount: body.amount,
          description: `${body.noteType}: ${body.reason}`,
          entryDate: nDate,
          createdById: req.user!.id,
        },
      });

      return created;
    });

    res.status(201).json({ data: note });
  } catch (err) {
    next(err);
  }
});

// Authorized Ledger Reversal (never silently delete posted financial entries)
router.post('/ledger/:id/reverse', requirePermission('accounting:approve'), async (req, res, next) => {
  try {
    const schema = z.object({ reason: z.string().min(3) });
    const { reason } = schema.parse(req.body);

    const reversal = await prisma.$transaction(async (tx) => {
      const orig = await tx.ledgerEntry.findFirstOrThrow({
        where: { id: req.params.id, companyId: req.ctx!.companyId },
      });

      const rev = await tx.ledgerEntry.create({
        data: {
          companyId: orig.companyId,
          branchId: orig.branchId,
          financialYearId: orig.financialYearId,
          partyType: orig.partyType,
          partyId: orig.partyId,
          referenceType: 'REVERSAL',
          referenceId: orig.id,
          referenceDocNo: `REV-${orig.referenceDocNo}`,
          direction: orig.direction === 'DEBIT' ? 'CREDIT' : 'DEBIT',
          amount: orig.amount,
          description: `Reversal of ${orig.referenceDocNo}: ${reason}`,
          entryDate: new Date(),
          isReversal: true,
          reversedEntryId: orig.id,
          createdById: req.user!.id,
        },
      });

      await writeAuditLog(tx, {
        companyId: orig.companyId,
        branchId: orig.branchId,
        financialYearId: orig.financialYearId,
        userId: req.user!.id,
        entityType: 'LedgerEntry',
        entityId: orig.id,
        action: 'REVERSE',
        afterData: { reversalId: rev.id, reason },
        ipAddress: req.ip,
      });

      return rev;
    });

    res.status(201).json({ data: reversal });
  } catch (err) {
    next(err);
  }
});

// Party Balances & Aging Summary
router.get('/balances', requirePermission('accounting:read'), async (req, res, next) => {
  try {
    const companyId = req.ctx!.companyId;
    const [clients, vendors, transporters, entries] = await Promise.all([
      prisma.client.findMany({ where: { companyId } }),
      prisma.vendor.findMany({ where: { companyId } }),
      prisma.transporter.findMany({ where: { companyId } }),
      prisma.ledgerEntry.findMany({ where: { companyId } }),
    ]);

    const now = Date.now();
    const mapParty = (
      partyType: 'CLIENT' | 'VENDOR' | 'TRANSPORTER',
      list: { id: string; code: string; name: string; openingBalance: unknown; phone: string | null }[]
    ) => {
      return list.map((p) => {
        const pEntries = entries.filter((e) => e.partyType === partyType && e.partyId === p.id);
        let debit = 0;
        let credit = 0;
        const aging = { b0_30: 0, b31_60: 0, b61_90: 0, b90Plus: 0 };

        for (const e of pEntries) {
          const amt = Number(e.amount);
          if (e.direction === 'DEBIT') debit += amt;
          else credit += amt;

          const ageDays = Math.floor((now - new Date(e.entryDate).getTime()) / (1000 * 60 * 60 * 24));
          const signed = partyType === 'CLIENT'
            ? (e.direction === 'DEBIT' ? amt : -amt)
            : (e.direction === 'CREDIT' ? amt : -amt);

          if (ageDays <= 30) aging.b0_30 += signed;
          else if (ageDays <= 60) aging.b31_60 += signed;
          else if (ageDays <= 90) aging.b61_90 += signed;
          else aging.b90Plus += signed;
        }

        const opening = Number(p.openingBalance || 0);
        const netBalance =
          partyType === 'CLIENT'
            ? opening + debit - credit
            : opening + credit - debit;

        return {
          partyType,
          partyId: p.id,
          code: p.code,
          name: p.name,
          phone: p.phone,
          openingBalance: Number(opening.toFixed(2)),
          totalDebit: Number(debit.toFixed(2)),
          totalCredit: Number(credit.toFixed(2)),
          netBalance: Number(netBalance.toFixed(2)),
          aging: {
            b0_30: Number(aging.b0_30.toFixed(2)),
            b31_60: Number(aging.b31_60.toFixed(2)),
            b61_90: Number(aging.b61_90.toFixed(2)),
            b90Plus: Number(aging.b90Plus.toFixed(2)),
          },
        };
      });
    };

    const receivables = mapParty('CLIENT', clients);
    const vendorPayables = mapParty('VENDOR', vendors);
    const transporterPayables = mapParty('TRANSPORTER', transporters);

    res.json({
      data: {
        receivables,
        payables: [...vendorPayables, ...transporterPayables],
      },
    });
  } catch (err) {
    next(err);
  }
});

// Party Ledger
router.get('/ledger', requirePermission('accounting:read'), async (req, res, next) => {
  try {
    const { page, limit, skip, fromDate, toDate } = parsePagination(req);
    const partyType = typeof req.query.partyType === 'string' && req.query.partyType !== 'ALL'
      ? (req.query.partyType as 'CLIENT' | 'VENDOR' | 'TRANSPORTER')
      : undefined;
    const partyId = typeof req.query.partyId === 'string' ? req.query.partyId : undefined;

    const where = {
      companyId: req.ctx!.companyId,
      ...(partyType ? { partyType } : {}),
      ...(partyId ? { partyId } : {}),
      ...(fromDate || toDate
        ? {
            entryDate: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.ledgerEntry.findMany({
        where,
        orderBy: { entryDate: 'desc' },
        skip,
        take: limit,
      }),
      prisma.ledgerEntry.count({ where }),
    ]);

    res.json(paginatedResponse(rows, total, page, limit));
  } catch (err) {
    next(err);
  }
});

// Party Ledger PDF (PostgreSQL)
router.get('/ledger/pdf', requirePermission('accounting:read'), async (req, res, next) => {
  try {
    const companyId = req.ctx!.companyId;
    const partyType = typeof req.query.partyType === 'string' && req.query.partyType !== 'ALL'
      ? (req.query.partyType as 'CLIENT' | 'VENDOR' | 'TRANSPORTER')
      : undefined;
    const partyId = typeof req.query.partyId === 'string' && req.query.partyId !== 'ALL'
      ? req.query.partyId
      : undefined;

    const [company, entries] = await Promise.all([
      prisma.company.findUniqueOrThrow({ where: { id: companyId } }),
      prisma.ledgerEntry.findMany({
        where: { companyId, ...(partyType ? { partyType } : {}), ...(partyId ? { partyId } : {}) },
        orderBy: { entryDate: 'asc' },
      }),
    ]);

    const totalDebit = entries.filter((e) => e.direction === 'DEBIT').reduce((s, e) => s + Number(e.amount), 0);
    const totalCredit = entries.filter((e) => e.direction === 'CREDIT').reduce((s, e) => s + Number(e.amount), 0);
    const closingBalance = partyType === 'CLIENT' ? totalDebit - totalCredit : totalCredit - totalDebit;

    sendPartyLedgerPdf(res, {
      company,
      partyName: partyId || 'All Parties',
      partyType: partyType || 'ALL',
      totalDebit,
      totalCredit,
      closingBalance,
      entries,
    });
  } catch (err) {
    next(err);
  }
});

// FIFO Vendor / Transporter Payment Settlement (PostgreSQL Transaction)
router.post('/payments/fifo', requirePermission('accounting:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      partyType: z.enum(['VENDOR', 'TRANSPORTER']),
      partyId: z.string().min(1),
      paymentMode: z.enum(['NEFT', 'RTGS', 'IMPS', 'UPI', 'CHEQUE', 'CASH', 'BANK_TRANSFER']).default('NEFT'),
      paymentDate: z.string(),
      amount: z.number().positive(),
      tdsAmount: z.number().nonnegative().default(0),
      referenceNo: z.string().optional(),
      remarks: z.string().optional(),
    });
    const body = schema.parse(req.body);

    const created = await prisma.$transaction(async (tx) => {
      let remaining = body.amount;
      const eligibleGrns = await tx.gRN.findMany({
        where: {
          companyId: req.ctx!.companyId,
          verificationStatus: 'VERIFIED',
          isPaymentHeld: false,
          ...(body.partyType === 'VENDOR' ? { vendorId: body.partyId } : { transporterId: body.partyId }),
        },
        orderBy: { grnDate: 'asc' },
      });

      const fifoAllocations: { grnId: string; docNumber: string; date: Date; settledAmount: number }[] = [];
      for (const g of eligibleGrns) {
        if (remaining <= 0) break;
        const due = Number(g.netPayableAmount) - Number(g.paidAmount);
        if (due <= 0) continue;
        const settle = Math.min(remaining, due);
        await tx.gRN.update({
          where: { id: g.id },
          data: { paidAmount: Number(g.paidAmount) + settle },
        });
        remaining -= settle;
        fifoAllocations.push({ grnId: g.id, docNumber: g.docNumber, date: g.grnDate, settledAmount: settle });
      }

      const docNumber = await generateDocNumber(tx, req.ctx!.companyId, req.ctx!.financialYearId, 'PAY');
      const pDate = new Date(`${body.paymentDate}T00:00:00+05:30`);
      const payment = await tx.payment.create({
        data: {
          docNumber,
          companyId: req.ctx!.companyId,
          branchId: req.ctx!.branchId,
          financialYearId: req.ctx!.financialYearId,
          paymentType: 'PAYMENT',
          partyType: body.partyType,
          partyId: body.partyId,
          paymentMode: body.paymentMode,
          paymentDate: pDate,
          amount: body.amount,
          tdsAmount: body.tdsAmount,
          netAmount: Number((body.amount - body.tdsAmount).toFixed(2)),
          isFifo: true,
          fifoAllocations,
          referenceNo: body.referenceNo,
          remarks: body.remarks,
          createdById: req.user!.id,
          approvedById: req.user!.id,
          approvedAt: new Date(),
        },
      });

      await tx.ledgerEntry.create({
        data: {
          companyId: req.ctx!.companyId,
          branchId: req.ctx!.branchId,
          financialYearId: req.ctx!.financialYearId,
          partyType: body.partyType,
          partyId: body.partyId,
          referenceType: 'PAYMENT',
          referenceId: payment.id,
          referenceDocNo: docNumber,
          direction: 'DEBIT',
          amount: body.amount,
          description: `FIFO Payment (${fifoAllocations.length} GRNs settled)`,
          entryDate: pDate,
          createdById: req.user!.id,
        },
      });

      return payment;
    });

    res.status(201).json({ data: created });
  } catch (err) {
    next(err);
  }
});

// Hold / Release GRN Payment (Restricted Permission)
router.post('/grns/:id/hold', requirePermission('accounting:approve'), async (req, res, next) => {
  try {
    const schema = z.object({
      hold: z.boolean(),
      heldAmount: z.number().nonnegative().optional(),
      reason: z.string().optional(),
    });
    const body = schema.parse(req.body);
    const existing = await prisma.gRN.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
    });
    const updated = await prisma.gRN.update({
      where: { id: existing.id },
      data: {
        isPaymentHeld: body.hold,
        heldAmount: body.hold ? (body.heldAmount ?? existing.netPayableAmount) : 0,
        holdReason: body.hold ? (body.reason || 'Payment held by authorized user') : null,
      },
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

// Payment Advice PDF
router.get('/payments/:id/advice.pdf', requirePermission('accounting:read'), async (req, res, next) => {
  try {
    const payment = await prisma.payment.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
      include: { company: true },
    });
    sendPaymentAdvicePdf(res, payment);
  } catch (err) {
    next(err);
  }
});

// Payments & Receipts
router.get('/payments', requirePermission('accounting:read'), async (req, res, next) => {
  try {
    const { page, limit, skip, search, fromDate, toDate } = parsePagination(req);
    const paymentType = typeof req.query.paymentType === 'string' && req.query.paymentType !== 'ALL'
      ? (req.query.paymentType as 'RECEIPT' | 'PAYMENT')
      : undefined;

    const where = {
      companyId: req.ctx!.companyId,
      financialYearId: req.ctx!.financialYearId,
      ...(paymentType ? { paymentType } : {}),
      ...(fromDate || toDate
        ? {
            paymentDate: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { docNumber: { contains: search, mode: 'insensitive' as const } },
              { referenceNo: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.payment.findMany({
        where,
        orderBy: { paymentDate: 'desc' },
        skip,
        take: limit,
      }),
      prisma.payment.count({ where }),
    ]);

    res.json(paginatedResponse(rows, total, page, limit));
  } catch (err) {
    next(err);
  }
});

// Party Ledger PDF (PostgreSQL)
router.get('/ledger/pdf', requirePermission('accounting:read'), async (req, res, next) => {
  try {
    const companyId = req.ctx!.companyId;
    const partyType = typeof req.query.partyType === 'string' && req.query.partyType !== 'ALL'
      ? (req.query.partyType as 'CLIENT' | 'VENDOR' | 'TRANSPORTER')
      : undefined;
    const partyId = typeof req.query.partyId === 'string' && req.query.partyId !== 'ALL'
      ? req.query.partyId
      : undefined;

    const [company, entries] = await Promise.all([
      prisma.company.findUniqueOrThrow({ where: { id: companyId } }),
      prisma.ledgerEntry.findMany({
        where: { companyId, ...(partyType ? { partyType } : {}), ...(partyId ? { partyId } : {}) },
        orderBy: { entryDate: 'asc' },
      }),
    ]);

    const totalDebit = entries.filter((e) => e.direction === 'DEBIT').reduce((s, e) => s + Number(e.amount), 0);
    const totalCredit = entries.filter((e) => e.direction === 'CREDIT').reduce((s, e) => s + Number(e.amount), 0);
    const closingBalance = partyType === 'CLIENT' ? totalDebit - totalCredit : totalCredit - totalDebit;

    sendPartyLedgerPdf(res, {
      company,
      partyName: partyId || 'All Parties',
      partyType: partyType || 'ALL',
      totalDebit,
      totalCredit,
      closingBalance,
      entries,
    });
  } catch (err) {
    next(err);
  }
});

// FIFO Vendor / Transporter Payment Settlement (PostgreSQL Transaction)
router.post('/payments/fifo', requirePermission('accounting:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      partyType: z.enum(['VENDOR', 'TRANSPORTER']),
      partyId: z.string().min(1),
      paymentMode: z.enum(['NEFT', 'RTGS', 'IMPS', 'UPI', 'CHEQUE', 'CASH', 'BANK_TRANSFER']).default('NEFT'),
      paymentDate: z.string(),
      amount: z.number().positive(),
      tdsAmount: z.number().nonnegative().default(0),
      referenceNo: z.string().optional(),
      remarks: z.string().optional(),
    });
    const body = schema.parse(req.body);

    const created = await prisma.$transaction(async (tx) => {
      let remaining = body.amount;
      const eligibleGrns = await tx.gRN.findMany({
        where: {
          companyId: req.ctx!.companyId,
          verificationStatus: 'VERIFIED',
          isPaymentHeld: false,
          ...(body.partyType === 'VENDOR' ? { vendorId: body.partyId } : { transporterId: body.partyId }),
        },
        orderBy: { grnDate: 'asc' },
      });

      const fifoAllocations: { grnId: string; docNumber: string; date: Date; settledAmount: number }[] = [];
      for (const g of eligibleGrns) {
        if (remaining <= 0) break;
        const due = Number(g.netPayableAmount) - Number(g.paidAmount);
        if (due <= 0) continue;
        const settle = Math.min(remaining, due);
        await tx.gRN.update({
          where: { id: g.id },
          data: { paidAmount: Number(g.paidAmount) + settle },
        });
        remaining -= settle;
        fifoAllocations.push({ grnId: g.id, docNumber: g.docNumber, date: g.grnDate, settledAmount: settle });
      }

      const docNumber = await generateDocNumber(tx, req.ctx!.companyId, req.ctx!.financialYearId, 'PAY');
      const pDate = new Date(`${body.paymentDate}T00:00:00+05:30`);
      const payment = await tx.payment.create({
        data: {
          docNumber,
          companyId: req.ctx!.companyId,
          branchId: req.ctx!.branchId,
          financialYearId: req.ctx!.financialYearId,
          paymentType: 'PAYMENT',
          partyType: body.partyType,
          partyId: body.partyId,
          paymentMode: body.paymentMode,
          paymentDate: pDate,
          amount: body.amount,
          tdsAmount: body.tdsAmount,
          netAmount: Number((body.amount - body.tdsAmount).toFixed(2)),
          isFifo: true,
          fifoAllocations,
          referenceNo: body.referenceNo,
          remarks: body.remarks,
          createdById: req.user!.id,
          approvedById: req.user!.id,
          approvedAt: new Date(),
        },
      });

      await tx.ledgerEntry.create({
        data: {
          companyId: req.ctx!.companyId,
          branchId: req.ctx!.branchId,
          financialYearId: req.ctx!.financialYearId,
          partyType: body.partyType,
          partyId: body.partyId,
          referenceType: 'PAYMENT',
          referenceId: payment.id,
          referenceDocNo: docNumber,
          direction: 'DEBIT',
          amount: body.amount,
          description: `FIFO Payment (${fifoAllocations.length} GRNs settled)`,
          entryDate: pDate,
          createdById: req.user!.id,
        },
      });

      return payment;
    });

    res.status(201).json({ data: created });
  } catch (err) {
    next(err);
  }
});

// Hold / Release GRN Payment (Restricted Permission)
router.post('/grns/:id/hold', requirePermission('accounting:approve'), async (req, res, next) => {
  try {
    const schema = z.object({
      hold: z.boolean(),
      heldAmount: z.number().nonnegative().optional(),
      reason: z.string().optional(),
    });
    const body = schema.parse(req.body);
    const existing = await prisma.gRN.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
    });
    const updated = await prisma.gRN.update({
      where: { id: existing.id },
      data: {
        isPaymentHeld: body.hold,
        heldAmount: body.hold ? (body.heldAmount ?? existing.netPayableAmount) : 0,
        holdReason: body.hold ? (body.reason || 'Payment held by authorized user') : null,
      },
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

// Payment Advice PDF
router.get('/payments/:id/advice.pdf', requirePermission('accounting:read'), async (req, res, next) => {
  try {
    const payment = await prisma.payment.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
      include: { company: true },
    });
    sendPaymentAdvicePdf(res, payment);
  } catch (err) {
    next(err);
  }
});

router.post('/payments', requirePermission('accounting:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      paymentType: z.enum(['RECEIPT', 'PAYMENT']),
      partyType: z.enum(['CLIENT', 'VENDOR', 'TRANSPORTER']),
      partyId: z.string().min(1),
      paymentMode: z.enum(['NEFT', 'RTGS', 'IMPS', 'UPI', 'CHEQUE', 'CASH', 'BANK_TRANSFER', 'ADJUSTMENT']),
      paymentDate: z.string(),
      amount: z.number().positive(),
      tdsAmount: z.number().nonnegative().default(0),
      isAdvance: z.boolean().default(false),
      referenceNo: z.string().optional(),
      bankName: z.string().optional(),
      remarks: z.string().optional(),
      allocations: z.array(z.object({ invoiceId: z.string(), amount: z.number().positive() })).optional(),
    });
    const body = schema.parse(req.body);

    const payment = await prisma.$transaction(async (tx) => {
      const docNumber = await generateDocNumber(
        tx,
        req.ctx!.companyId,
        req.ctx!.financialYearId,
        'PAY'
      );

      const netAmount = Number((body.amount - body.tdsAmount).toFixed(2));
      const pDate = new Date(`${body.paymentDate}T00:00:00+05:30`);

      const created = await tx.payment.create({
        data: {
          docNumber,
          companyId: req.ctx!.companyId,
          branchId: req.ctx!.branchId,
          financialYearId: req.ctx!.financialYearId,
          paymentType: body.paymentType,
          partyType: body.partyType,
          partyId: body.partyId,
          paymentMode: body.paymentMode,
          paymentDate: pDate,
          amount: body.amount,
          tdsAmount: body.tdsAmount,
          netAmount,
          isAdvance: body.isAdvance,
          referenceNo: body.referenceNo,
          bankName: body.bankName,
          remarks: body.remarks,
          createdById: req.user!.id,
          approvedById: req.user!.id,
          approvedAt: new Date(),
        },
      });

      // Receipt from Client => CREDIT Client; Payment to Vendor/Transporter => DEBIT Vendor/Transporter
      const direction = body.paymentType === 'RECEIPT' ? 'CREDIT' : 'DEBIT';
      await tx.ledgerEntry.create({
        data: {
          companyId: req.ctx!.companyId,
          branchId: req.ctx!.branchId,
          financialYearId: req.ctx!.financialYearId,
          partyType: body.partyType,
          partyId: body.partyId,
          referenceType: 'PAYMENT',
          referenceId: created.id,
          referenceDocNo: docNumber,
          direction,
          amount: body.amount,
          description: `${body.paymentType} via ${body.paymentMode}${body.referenceNo ? ` (${body.referenceNo})` : ''}`,
          entryDate: pDate,
          createdById: req.user!.id,
        },
      });

      // Allocate against invoices if provided
      if (body.allocations && body.allocations.length > 0) {
        for (const alloc of body.allocations) {
          const inv = await tx.invoice.findFirstOrThrow({
            where: { id: alloc.invoiceId, companyId: req.ctx!.companyId },
          });
          const newPaid = Number(inv.paidAmount) + alloc.amount;
          const newOutstanding = Math.max(0, Number(inv.totalAmount) - newPaid);
          await tx.paymentAllocation.create({
            data: { paymentId: created.id, invoiceId: inv.id, amount: alloc.amount },
          });
          await tx.invoice.update({
            where: { id: inv.id },
            data: {
              paidAmount: newPaid,
              outstandingAmount: newOutstanding,
              paymentStatus: newOutstanding <= 0 ? 'PAID' : 'PARTIALLY_PAID',
            },
          });
        }
      }

      await writeAuditLog(tx, {
        companyId: req.ctx!.companyId,
        branchId: req.ctx!.branchId,
        financialYearId: req.ctx!.financialYearId,
        userId: req.user!.id,
        entityType: 'Payment',
        entityId: created.id,
        action: 'CREATE',
        afterData: { docNumber, paymentType: body.paymentType, amount: body.amount },
        ipAddress: req.ip,
      });

      return created;
    });

    res.status(201).json({ data: payment });
  } catch (err) {
    next(err);
  }
});

// Payment Follow-Ups
router.get('/follow-ups', requirePermission('accounting:read'), async (req, res, next) => {
  try {
    const status = typeof req.query.status === 'string' && req.query.status !== 'ALL'
      ? (req.query.status as 'OPEN' | 'PROMISED' | 'COMPLETED' | 'OVERDUE' | 'CANCELLED')
      : undefined;

    const rows = await prisma.paymentFollowUp.findMany({
      where: {
        companyId: req.ctx!.companyId,
        ...(status ? { status } : {}),
      },
      orderBy: [{ nextFollowUpDate: 'asc' }, { createdAt: 'desc' }],
    });
    res.json({ data: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/follow-ups', requirePermission('accounting:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      partyType: z.enum(['CLIENT', 'VENDOR', 'TRANSPORTER']),
      partyId: z.string().min(1),
      followUpDate: z.string(),
      nextFollowUpDate: z.string().optional().nullable(),
      promisedAmount: z.number().nonnegative().optional().nullable(),
      contactPerson: z.string().optional(),
      remarks: z.string().min(2),
      status: z.enum(['OPEN', 'PROMISED', 'COMPLETED', 'OVERDUE', 'CANCELLED']).default('OPEN'),
    });
    const body = schema.parse(req.body);

    const followUp = await prisma.paymentFollowUp.create({
      data: {
        companyId: req.ctx!.companyId,
        branchId: req.ctx!.branchId,
        financialYearId: req.ctx!.financialYearId,
        partyType: body.partyType,
        partyId: body.partyId,
        followUpDate: new Date(`${body.followUpDate}T00:00:00+05:30`),
        nextFollowUpDate: body.nextFollowUpDate ? new Date(`${body.nextFollowUpDate}T00:00:00+05:30`) : null,
        promisedAmount: body.promisedAmount ?? null,
        contactPerson: body.contactPerson,
        remarks: body.remarks,
        status: body.status,
        assignedToId: req.user!.id,
        createdById: req.user!.id,
      },
    });
    res.status(201).json({ data: followUp });
  } catch (err) {
    next(err);
  }
});

router.patch('/follow-ups/:id', requirePermission('accounting:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      status: z.enum(['OPEN', 'PROMISED', 'COMPLETED', 'OVERDUE', 'CANCELLED']).optional(),
      remarks: z.string().optional(),
      nextFollowUpDate: z.string().optional().nullable(),
    });
    const body = schema.parse(req.body);
    const existing = await prisma.paymentFollowUp.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
    });
    const updated = await prisma.paymentFollowUp.update({
      where: { id: existing.id },
      data: {
        ...(body.status ? { status: body.status } : {}),
        ...(body.remarks ? { remarks: body.remarks } : {}),
        ...(body.nextFollowUpDate !== undefined
          ? { nextFollowUpDate: body.nextFollowUpDate ? new Date(`${body.nextFollowUpDate}T00:00:00+05:30`) : null }
          : {}),
      },
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

// Reconciliations
router.get('/reconciliations', requirePermission('accounting:read'), async (req, res, next) => {
  try {
    const rows = await prisma.reconciliation.findMany({
      where: { companyId: req.ctx!.companyId },
      include: { grn: { select: { id: true, docNumber: true, grnDate: true, challanNo: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ data: rows });
  } catch (err) {
    next(err);
  }
});

router.patch('/reconciliations/:id/resolve', requirePermission('accounting:write'), async (req, res, next) => {
  try {
    const schema = z.object({ resolutionNotes: z.string().min(2) });
    const { resolutionNotes } = schema.parse(req.body);
    const existing = await prisma.reconciliation.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
    });
    const updated = await prisma.reconciliation.update({
      where: { id: existing.id },
      data: {
        status: 'RESOLVED',
        resolutionNotes,
        resolvedById: req.user!.id,
        resolvedAt: new Date(),
      },
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

router.get('/export/ledger.xlsx', requirePermission('accounting:read'), async (req, res, next) => {
  try {
    const entries = await prisma.ledgerEntry.findMany({
      where: { companyId: req.ctx!.companyId },
      orderBy: { entryDate: 'desc' },
      take: 1000,
    });
    await sendExcelWorkbook(
      res,
      'party-ledger.xlsx',
      'Ledger',
      [
        { header: 'Date', key: 'date', width: 14 },
        { header: 'Party Type', key: 'partyType', width: 14 },
        { header: 'Doc No', key: 'docNo', width: 20 },
        { header: 'Direction', key: 'direction', width: 10 },
        { header: 'Amount (INR)', key: 'amount', width: 16 },
        { header: 'Description', key: 'description', width: 40 },
      ],
      entries.map((e) => ({
        date: new Date(e.entryDate).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }),
        partyType: e.partyType,
        docNo: e.referenceDocNo,
        direction: e.direction,
        amount: Number(e.amount),
        description: e.description,
      }))
    );
  } catch (err) {
    next(err);
  }
});

export default router;
