import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, requireCompanyContext, requirePermission } from '../middleware/auth';
import { upload } from '../middleware/upload';
import { writeAuditLog } from '../utils/audit';
import { paginatedResponse, parsePagination } from '../utils/pagination';

const router = Router();
router.use(authenticate, requireCompanyContext);

// Master Attachment Upload
router.post('/upload', requirePermission('masters:write'), upload.single('file'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'File is required' });
    return;
  }
  const url = `/uploads/${req.ctx!.companyId}/${req.file.filename}`;
  res.status(201).json({ data: { originalName: req.file.originalname, url } });
});

// Payment Terms Master
router.get('/payment-terms', requirePermission('masters:read'), async (req, res, next) => {
  try {
    const terms = await prisma.paymentTerm.findMany({
      where: { companyId: req.ctx!.companyId },
      orderBy: { creditDays: 'asc' },
    });
    res.json({ data: terms, meta: { total: terms.length, page: 1, limit: 100, totalPages: 1 } });
  } catch (err) {
    next(err);
  }
});

router.post('/payment-terms', requirePermission('masters:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      code: z.string().min(1).max(24),
      name: z.string().min(2),
      creditDays: z.number().int().nonnegative().default(0),
      description: z.string().optional(),
      isActive: z.boolean().default(true),
    });
    const body = schema.parse(req.body);
    const term = await prisma.paymentTerm.create({
      data: {
        companyId: req.ctx!.companyId,
        code: body.code.toUpperCase(),
        name: body.name,
        creditDays: body.creditDays,
        description: body.description,
        isActive: body.isActive,
      },
    });
    res.status(201).json({ data: term });
  } catch (err) {
    next(err);
  }
});

router.patch('/payment-terms/:id', requirePermission('masters:write'), async (req, res, next) => {
  try {
    const existing = await prisma.paymentTerm.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
    });
    const updated = await prisma.paymentTerm.update({ where: { id: existing.id }, data: req.body });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

// Material Units
router.get('/units', requirePermission('masters:read'), async (req, res, next) => {
  try {
    const units = await prisma.materialUnit.findMany({
      where: { companyId: req.ctx!.companyId },
      orderBy: { code: 'asc' },
    });
    res.json({ data: units });
  } catch (err) {
    next(err);
  }
});

router.post('/units', requirePermission('masters:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      code: z.string().min(1).max(16),
      name: z.string().min(1),
      conversionToBase: z.number().positive().default(1),
    });
    const body = schema.parse(req.body);
    const unit = await prisma.materialUnit.create({
      data: {
        companyId: req.ctx!.companyId,
        code: body.code.toUpperCase(),
        name: body.name,
        conversionToBase: body.conversionToBase,
      },
    });
    res.status(201).json({ data: unit });
  } catch (err) {
    next(err);
  }
});

// Materials
router.get('/materials', requirePermission('masters:read'), async (req, res, next) => {
  try {
    const { page, limit, skip, search } = parsePagination(req);
    const category = typeof req.query.category === 'string' && req.query.category !== 'ALL' ? req.query.category : undefined;
    const lowStockOnly = req.query.lowStock === 'true';

    const where = {
      companyId: req.ctx!.companyId,
      ...(category ? { category } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { code: { contains: search, mode: 'insensitive' as const } },
              { hsnCode: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.material.findMany({
        where,
        include: { unit: true },
        orderBy: { name: 'asc' },
        skip,
        take: limit,
      }),
      prisma.material.count({ where }),
    ]);

    const filtered = lowStockOnly
      ? rows.filter((m) => Number(m.currentStock) <= Number(m.minStock))
      : rows;

    res.json(paginatedResponse(filtered, lowStockOnly ? filtered.length : total, page, limit));
  } catch (err) {
    next(err);
  }
});

router.post('/materials', requirePermission('masters:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      code: z.string().min(2),
      name: z.string().min(2),
      category: z.string().min(2),
      hsnCode: z.string().optional(),
      unitId: z.string().min(1),
      defaultPurchaseRate: z.number().nonnegative().default(0),
      defaultSaleRate: z.number().nonnegative().default(0),
      gstPercent: z.number().min(0).max(28).default(5),
      tolerancePercent: z.number().min(0).max(50).default(2),
      minStock: z.number().nonnegative().default(0),
      currentStock: z.number().nonnegative().default(0),
      attachmentName: z.string().optional().nullable(),
      attachmentUrl: z.string().optional().nullable(),
    });
    const body = schema.parse(req.body);

    const material = await prisma.$transaction(async (tx) => {
      const created = await tx.material.create({
        data: {
          companyId: req.ctx!.companyId,
          code: body.code.toUpperCase(),
          name: body.name,
          category: body.category,
          hsnCode: body.hsnCode,
          unitId: body.unitId,
          defaultPurchaseRate: body.defaultPurchaseRate,
          defaultSaleRate: body.defaultSaleRate,
          gstPercent: body.gstPercent,
          tolerancePercent: body.tolerancePercent,
          minStock: body.minStock,
          currentStock: body.currentStock,
          attachmentName: body.attachmentName || null,
          attachmentUrl: body.attachmentUrl || null,
        },
        include: { unit: true },
      });

      await writeAuditLog(tx, {
        companyId: req.ctx!.companyId,
        branchId: req.ctx!.branchId,
        financialYearId: req.ctx!.financialYearId,
        userId: req.user!.id,
        entityType: 'Material',
        entityId: created.id,
        action: 'CREATE',
        afterData: created,
        ipAddress: req.ip,
      });

      return created;
    });

    res.status(201).json({ data: material });
  } catch (err) {
    next(err);
  }
});

router.patch('/materials/:id', requirePermission('masters:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(2).optional(),
      category: z.string().min(2).optional(),
      hsnCode: z.string().optional(),
      unitId: z.string().optional(),
      defaultPurchaseRate: z.number().nonnegative().optional(),
      defaultSaleRate: z.number().nonnegative().optional(),
      gstPercent: z.number().min(0).max(28).optional(),
      minStock: z.number().nonnegative().optional(),
      tolerancePercent: z.number().min(0).max(50).optional(),
      attachmentName: z.string().optional().nullable(),
      attachmentUrl: z.string().optional().nullable(),
      isActive: z.boolean().optional(),
    });
    const body = schema.parse(req.body);

    const existing = await prisma.material.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
    });

    const updated = await prisma.material.update({
      where: { id: existing.id },
      data: body,
      include: { unit: true },
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

router.patch('/vendors/:id', requirePermission('masters:write'), async (req, res, next) => {
  try {
    const existing = await prisma.vendor.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
    });
    const updated = await prisma.vendor.update({ where: { id: existing.id }, data: req.body });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

router.patch('/clients/:id', requirePermission('masters:write'), async (req, res, next) => {
  try {
    const existing = await prisma.client.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
    });
    const updated = await prisma.client.update({ where: { id: existing.id }, data: req.body });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

router.patch('/transporters/:id', requirePermission('masters:write'), async (req, res, next) => {
  try {
    const existing = await prisma.transporter.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
    });
    const updated = await prisma.transporter.update({ where: { id: existing.id }, data: req.body });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

router.patch('/vehicles/:id', requirePermission('masters:write'), async (req, res, next) => {
  try {
    const existing = await prisma.vehicle.findFirstOrThrow({
      where: { id: req.params.id, companyId: req.ctx!.companyId },
    });
    const updated = await prisma.vehicle.update({
      where: { id: existing.id },
      data: req.body,
      include: { transporter: { select: { id: true, name: true, code: true } } },
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

// Vendors (Crushers & Suppliers)
router.get('/vendors', requirePermission('masters:read'), async (req, res, next) => {
  try {
    const { page, limit, skip, search } = parsePagination(req);
    const vendorType = typeof req.query.vendorType === 'string' && req.query.vendorType !== 'ALL'
      ? (req.query.vendorType as 'CRUSHER' | 'SUPPLIER' | 'SERVICE_PROVIDER')
      : undefined;

    const where = {
      companyId: req.ctx!.companyId,
      ...(vendorType ? { vendorType } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { code: { contains: search, mode: 'insensitive' as const } },
              { gstin: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.vendor.findMany({ where, orderBy: { name: 'asc' }, skip, take: limit }),
      prisma.vendor.count({ where }),
    ]);

    res.json(paginatedResponse(rows, total, page, limit));
  } catch (err) {
    next(err);
  }
});

router.post('/vendors', requirePermission('masters:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      code: z.string().min(2),
      name: z.string().min(2),
      vendorType: z.enum(['CRUSHER', 'TRANSPORTER', 'FOR', 'SUPPLIER', 'SERVICE_PROVIDER', 'OTHER']).default('CRUSHER'),
      contactPerson: z.string().optional().nullable(),
      gstin: z.string().optional().nullable(),
      pan: z.string().optional().nullable(),
      phone: z.string().optional().nullable(),
      email: z.string().email().optional().or(z.literal('')).nullable(),
      address: z.string().optional().nullable(),
      city: z.string().optional().nullable(),
      state: z.string().optional().nullable(),
      creditDays: z.number().int().nonnegative().default(30),
      openingBalance: z.number().default(0),
      paymentTerms: z.string().optional().nullable(),
      taxMode: z.enum(['RCM', 'GST']).default('GST'),
      tdsPercent: z.number().min(0).max(20).default(0),
      alternateContacts: z.any().optional(),
      attachmentName: z.string().optional().nullable(),
      attachmentUrl: z.string().optional().nullable(),
      isActive: z.boolean().default(true),
    });
    const body = schema.parse(req.body);
    const vendor = await prisma.vendor.create({
      data: {
        companyId: req.ctx!.companyId,
        ...body,
        code: body.code.toUpperCase(),
        email: body.email || null,
      },
    });
    res.status(201).json({ data: vendor });
  } catch (err) {
    next(err);
  }
});

// Clients (Buyers)
router.get('/clients', requirePermission('masters:read'), async (req, res, next) => {
  try {
    const { page, limit, skip, search } = parsePagination(req);
    const where = {
      companyId: req.ctx!.companyId,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { code: { contains: search, mode: 'insensitive' as const } },
              { gstin: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.client.findMany({ where, orderBy: { name: 'asc' }, skip, take: limit }),
      prisma.client.count({ where }),
    ]);
    res.json(paginatedResponse(rows, total, page, limit));
  } catch (err) {
    next(err);
  }
});

router.post('/clients', requirePermission('masters:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      code: z.string().min(2),
      name: z.string().min(2),
      contactPerson: z.string().optional().nullable(),
      gstin: z.string().optional().nullable(),
      pan: z.string().optional().nullable(),
      phone: z.string().optional().nullable(),
      email: z.string().email().optional().or(z.literal('')).nullable(),
      billingAddress: z.string().optional().nullable(),
      shippingAddress: z.string().optional().nullable(),
      city: z.string().optional().nullable(),
      state: z.string().optional().nullable(),
      creditLimit: z.number().nonnegative().default(0),
      creditDays: z.number().int().nonnegative().default(30),
      openingBalance: z.number().default(0),
      paymentTerms: z.string().optional().nullable(),
      alternateContacts: z.any().optional(),
      deliveryAddresses: z.any().optional(),
      attachmentName: z.string().optional().nullable(),
      attachmentUrl: z.string().optional().nullable(),
      isActive: z.boolean().default(true),
    });
    const body = schema.parse(req.body);
    const client = await prisma.client.create({
      data: {
        companyId: req.ctx!.companyId,
        ...body,
        code: body.code.toUpperCase(),
        email: body.email || null,
      },
    });
    res.status(201).json({ data: client });
  } catch (err) {
    next(err);
  }
});

// Transporters
router.get('/transporters', requirePermission('masters:read'), async (req, res, next) => {
  try {
    const { page, limit, skip, search } = parsePagination(req);
    const where = {
      companyId: req.ctx!.companyId,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { code: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.transporter.findMany({
        where,
        include: { vehicles: true },
        orderBy: { name: 'asc' },
        skip,
        take: limit,
      }),
      prisma.transporter.count({ where }),
    ]);
    res.json(paginatedResponse(rows, total, page, limit));
  } catch (err) {
    next(err);
  }
});

router.post('/transporters', requirePermission('masters:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      code: z.string().min(2),
      name: z.string().min(2),
      gstin: z.string().optional(),
      pan: z.string().optional(),
      phone: z.string().optional(),
      email: z.string().email().optional().or(z.literal('')),
      address: z.string().optional(),
      tdsPercent: z.number().min(0).max(20).default(1),
      openingBalance: z.number().default(0),
    });
    const body = schema.parse(req.body);
    const transporter = await prisma.transporter.create({
      data: {
        companyId: req.ctx!.companyId,
        ...body,
        code: body.code.toUpperCase(),
        email: body.email || null,
      },
    });
    res.status(201).json({ data: transporter });
  } catch (err) {
    next(err);
  }
});

// Vehicles
router.get('/vehicles', requirePermission('masters:read'), async (req, res, next) => {
  try {
    const { page, limit, skip, search } = parsePagination(req);
    const where = {
      companyId: req.ctx!.companyId,
      ...(search
        ? {
            OR: [
              { registrationNo: { contains: search, mode: 'insensitive' as const } },
              { vehicleType: { contains: search, mode: 'insensitive' as const } },
              { driverName: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.vehicle.findMany({
        where,
        include: { transporter: { select: { id: true, name: true, code: true } } },
        orderBy: { registrationNo: 'asc' },
        skip,
        take: limit,
      }),
      prisma.vehicle.count({ where }),
    ]);
    res.json(paginatedResponse(rows, total, page, limit));
  } catch (err) {
    next(err);
  }
});

router.post('/vehicles', requirePermission('masters:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      transporterId: z.string().optional().nullable(),
      registrationNo: z.string().min(4),
      vehicleType: z.string().min(2),
      capacityMt: z.number().positive(),
      driverName: z.string().optional(),
      driverPhone: z.string().optional(),
      isCompanyOwned: z.boolean().default(false),
    });
    const body = schema.parse(req.body);
    const vehicle = await prisma.vehicle.create({
      data: {
        companyId: req.ctx!.companyId,
        transporterId: body.transporterId || null,
        registrationNo: body.registrationNo.toUpperCase(),
        vehicleType: body.vehicleType,
        capacityMt: body.capacityMt,
        driverName: body.driverName,
        driverPhone: body.driverPhone,
        isCompanyOwned: body.isCompanyOwned,
      },
      include: { transporter: { select: { id: true, name: true, code: true } } },
    });
    res.status(201).json({ data: vehicle });
  } catch (err) {
    next(err);
  }
});

export default router;
