import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import {
  authenticate,
  requireCompanyContext,
  requirePermission,
  requireSuperAdmin,
} from '../middleware/auth';
import { writeAuditLog } from '../utils/audit';
import { paginatedResponse, parsePagination } from '../utils/pagination';

const router = Router();
router.use(authenticate);

// Companies (Super-Admin)
router.get('/companies', requireSuperAdmin, async (_req, res, next) => {
  try {
    const companies = await prisma.company.findMany({
      include: {
        branches: true,
        financialYears: { orderBy: { startDate: 'desc' } },
      },
      orderBy: { code: 'asc' },
    });
    res.json({ data: companies });
  } catch (err) {
    next(err);
  }
});

router.post('/companies', requireSuperAdmin, async (req, res, next) => {
  try {
    const schema = z.object({
      code: z.string().min(2).max(16),
      name: z.string().min(2),
      legalName: z.string().optional(),
      gstin: z.string().optional(),
      pan: z.string().optional(),
      address: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
      pincode: z.string().optional(),
      phone: z.string().optional(),
      email: z.string().email().optional().or(z.literal('')),
      logoUrl: z.string().optional(),
      bankDetails: z.any().optional(),
      branchName: z.string().default('Head Office'),
      branchCode: z.string().default('HO'),
      fyCode: z.string().default('2026-27'),
    });
    const body = schema.parse(req.body);

    const company = await prisma.$transaction(async (tx) => {
      const created = await tx.company.create({
        data: {
          code: body.code.toUpperCase(),
          name: body.name,
          legalName: body.legalName,
          gstin: body.gstin,
          pan: body.pan,
          address: body.address,
          city: body.city,
          state: body.state,
          pincode: body.pincode,
          phone: body.phone,
          email: body.email || null,
          logoUrl: body.logoUrl,
          bankDetails: body.bankDetails,
          currency: 'INR',
          timezone: 'Asia/Kolkata',
        },
      });

      await tx.branch.create({
        data: {
          companyId: created.id,
          code: body.branchCode.toUpperCase(),
          name: body.branchName,
          city: body.city,
          state: body.state,
        },
      });

      await tx.financialYear.create({
        data: {
          companyId: created.id,
          code: body.fyCode,
          startDate: new Date('2026-04-01T00:00:00+05:30'),
          endDate: new Date('2027-03-31T23:59:59+05:30'),
          isActive: true,
        },
      });

      await writeAuditLog(tx, {
        companyId: created.id,
        userId: req.user!.id,
        entityType: 'Company',
        entityId: created.id,
        action: 'CREATE',
        afterData: created,
        ipAddress: req.ip,
      });

      return created;
    });

    res.status(201).json({ data: company });
  } catch (err) {
    next(err);
  }
});

router.patch('/companies/:id', requireSuperAdmin, async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(2).optional(),
      legalName: z.string().optional(),
      gstin: z.string().optional(),
      pan: z.string().optional(),
      address: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
      pincode: z.string().optional(),
      phone: z.string().optional(),
      email: z.string().optional(),
      isActive: z.boolean().optional(),
      bankDetails: z.any().optional(),
      settings: z.any().optional(),
    });
    const body = schema.parse(req.body);
    const existing = await prisma.company.findUniqueOrThrow({ where: { id: req.params.id } });
    const updated = await prisma.$transaction(async (tx) => {
      const comp = await tx.company.update({ where: { id: existing.id }, data: body });
      await writeAuditLog(tx, {
        companyId: comp.id,
        userId: req.user!.id,
        entityType: 'Company',
        entityId: comp.id,
        action: 'UPDATE',
        beforeData: existing,
        afterData: comp,
        ipAddress: req.ip,
      });
      return comp;
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

// Branches
router.get('/branches', requireCompanyContext, async (req, res, next) => {
  try {
    const branches = await prisma.branch.findMany({
      where: { companyId: req.ctx!.companyId },
      orderBy: { code: 'asc' },
    });
    res.json({ data: branches });
  } catch (err) {
    next(err);
  }
});

router.post('/branches', requireCompanyContext, requirePermission('admin:manage'), async (req, res, next) => {
  try {
    const schema = z.object({
      code: z.string().min(2).max(16),
      name: z.string().min(2),
      address: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
    });
    const body = schema.parse(req.body);
    const branch = await prisma.branch.create({
      data: {
        companyId: req.ctx!.companyId,
        code: body.code.toUpperCase(),
        name: body.name,
        address: body.address,
        city: body.city,
        state: body.state,
      },
    });
    res.status(201).json({ data: branch });
  } catch (err) {
    next(err);
  }
});

// Financial Years
router.get('/financial-years', requireCompanyContext, async (req, res, next) => {
  try {
    const fys = await prisma.financialYear.findMany({
      where: { companyId: req.ctx!.companyId },
      orderBy: { startDate: 'desc' },
    });
    res.json({ data: fys });
  } catch (err) {
    next(err);
  }
});

router.post('/financial-years', requireCompanyContext, requirePermission('admin:manage'), async (req, res, next) => {
  try {
    const schema = z.object({
      code: z.string().min(4),
      startDate: z.string(),
      endDate: z.string(),
      isActive: z.boolean().default(true),
    });
    const body = schema.parse(req.body);
    const fy = await prisma.financialYear.create({
      data: {
        companyId: req.ctx!.companyId,
        code: body.code,
        startDate: new Date(`${body.startDate}T00:00:00+05:30`),
        endDate: new Date(`${body.endDate}T23:59:59+05:30`),
        isActive: body.isActive,
      },
    });
    res.status(201).json({ data: fy });
  } catch (err) {
    next(err);
  }
});

// Roles & Permissions
router.get('/roles', requireCompanyContext, async (_req, res, next) => {
  try {
    const roles = await prisma.role.findMany({
      include: { permissions: { include: { permission: true } } },
      orderBy: { name: 'asc' },
    });
    res.json({ data: roles });
  } catch (err) {
    next(err);
  }
});

router.post('/roles', requireCompanyContext, requirePermission('admin:manage'), async (req, res, next) => {
  try {
    const schema = z.object({
      code: z.string().min(2),
      name: z.string().min(2),
      description: z.string().optional(),
      permissionIds: z.array(z.string()).default([]),
    });
    const body = schema.parse(req.body);
    const created = await prisma.$transaction(async (tx) => {
      const role = await tx.role.create({
        data: {
          code: body.code.toUpperCase().replace(/\s+/g, '_'),
          name: body.name,
          description: body.description,
          isSystem: false,
        },
      });
      if (body.permissionIds.length > 0) {
        await tx.rolePermission.createMany({
          data: body.permissionIds.map((pid) => ({ roleId: role.id, permissionId: pid })),
        });
      }
      return role;
    });
    res.status(201).json({ data: created });
  } catch (err) {
    next(err);
  }
});

router.get('/permissions', requireCompanyContext, async (_req, res, next) => {
  try {
    const permissions = await prisma.permission.findMany({ orderBy: [{ module: 'asc' }, { code: 'asc' }] });
    res.json({ data: permissions });
  } catch (err) {
    next(err);
  }
});

router.patch('/roles/:id/permissions', requireCompanyContext, requirePermission('admin:manage'), async (req, res, next) => {
  try {
    const schema = z.object({ permissionIds: z.array(z.string()) });
    const { permissionIds } = schema.parse(req.body);

    const role = await prisma.$transaction(async (tx) => {
      const existing = await tx.role.findUniqueOrThrow({
        where: { id: req.params.id },
        include: { permissions: true },
      });

      await tx.rolePermission.deleteMany({ where: { roleId: existing.id } });
      if (permissionIds.length > 0) {
        await tx.rolePermission.createMany({
          data: permissionIds.map((pid) => ({ roleId: existing.id, permissionId: pid })),
        });
      }

      await writeAuditLog(tx, {
        companyId: req.ctx!.companyId,
        userId: req.user!.id,
        entityType: 'Role',
        entityId: existing.id,
        action: 'UPDATE_PERMISSIONS',
        beforeData: existing.permissions.map((p) => p.permissionId),
        afterData: permissionIds,
        ipAddress: req.ip,
      });

      return tx.role.findUniqueOrThrow({
        where: { id: existing.id },
        include: { permissions: { include: { permission: true } } },
      });
    });

    res.json({ data: role });
  } catch (err) {
    next(err);
  }
});

// Users & Role Assignments
router.get('/users', requireCompanyContext, requirePermission('admin:manage'), async (req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      where: req.user!.isSuperAdmin
        ? undefined
        : {
            companyRoles: {
              some: { companyId: req.ctx!.companyId },
            },
          },
      select: {
        id: true,
        email: true,
        name: true,
        phone: true,
        isSuperAdmin: true,
        isActive: true,
        defaultCompanyId: true,
        lastLoginAt: true,
        createdAt: true,
        companyRoles: {
          include: {
            company: { select: { id: true, code: true, name: true } },
            branch: { select: { id: true, code: true, name: true } },
            role: { select: { id: true, code: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ data: users });
  } catch (err) {
    next(err);
  }
});

router.post('/users', requireCompanyContext, requirePermission('admin:manage'), async (req, res, next) => {
  try {
    const schema = z.object({
      email: z.string().email(),
      name: z.string().min(2),
      phone: z.string().optional(),
      password: z.string().min(6),
      isSuperAdmin: z.boolean().default(false),
      companyId: z.string().optional(),
      branchId: z.string().optional(),
      roleId: z.string().min(1),
    });
    const body = schema.parse(req.body);
    const targetCompanyId = req.user!.isSuperAdmin && body.companyId ? body.companyId : req.ctx!.companyId;
    const passwordHash = await bcrypt.hash(body.password, 10);

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: body.email.toLowerCase(),
          name: body.name,
          phone: body.phone,
          passwordHash,
          isSuperAdmin: req.user!.isSuperAdmin ? body.isSuperAdmin : false,
          defaultCompanyId: targetCompanyId,
        },
        select: { id: true, email: true, name: true, isSuperAdmin: true, isActive: true },
      });

      await tx.userCompanyRole.create({
        data: {
          userId: user.id,
          companyId: targetCompanyId,
          branchId: body.branchId || null,
          roleId: body.roleId,
        },
      });

      await writeAuditLog(tx, {
        companyId: targetCompanyId,
        userId: req.user!.id,
        entityType: 'User',
        entityId: user.id,
        action: 'CREATE',
        afterData: { email: user.email, name: user.name, roleId: body.roleId },
        ipAddress: req.ip,
      });

      return user;
    });

    res.status(201).json({ data: created });
  } catch (err) {
    next(err);
  }
});

router.patch('/users/:id', requireCompanyContext, requirePermission('admin:manage'), async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(2).optional(),
      phone: z.string().optional(),
      isActive: z.boolean().optional(),
    });
    const body = schema.parse(req.body);
    const updated = await prisma.user.update({
      where: { id: req.params.id },
      data: body,
      select: { id: true, email: true, name: true, phone: true, isActive: true },
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/users/:id/assign-role', requireCompanyContext, requirePermission('admin:manage'), async (req, res, next) => {
  try {
    const schema = z.object({
      companyId: z.string().min(1),
      branchId: z.string().optional().nullable(),
      roleId: z.string().min(1),
    });
    const body = schema.parse(req.body);
    await prisma.$transaction(async (tx) => {
      await tx.userCompanyRole.deleteMany({
        where: { userId: req.params.id, companyId: body.companyId },
      });
      await tx.userCompanyRole.create({
        data: {
          userId: req.params.id,
          companyId: body.companyId,
          branchId: body.branchId || null,
          roleId: body.roleId,
        },
      });
      await writeAuditLog(tx, {
        companyId: body.companyId,
        userId: req.user!.id,
        entityType: 'UserCompanyRole',
        entityId: req.params.id,
        action: 'ASSIGN_ROLE',
        afterData: body,
        ipAddress: req.ip,
      });
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/users/:id/reset-password', requireCompanyContext, requirePermission('admin:manage'), async (req, res, next) => {
  try {
    const schema = z.object({ newPassword: z.string().min(6) });
    const { newPassword } = schema.parse(req.body);
    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: req.params.id }, data: { passwordHash } });
      await writeAuditLog(tx, {
        companyId: req.ctx!.companyId,
        userId: req.user!.id,
        entityType: 'User',
        entityId: req.params.id,
        action: 'RESET_PASSWORD',
        ipAddress: req.ip,
      });
    });
    res.json({ message: 'Password reset successfully' });
  } catch (err) {
    next(err);
  }
});

// Document Sequences & Company Settings
router.get('/document-sequences', requireCompanyContext, requirePermission('admin:manage'), async (req, res, next) => {
  try {
    const seqs = await prisma.documentSequence.findMany({
      where: { companyId: req.ctx!.companyId, financialYearId: req.ctx!.financialYearId },
      orderBy: { docType: 'asc' },
    });
    res.json({ data: seqs });
  } catch (err) {
    next(err);
  }
});

router.get('/settings', requireCompanyContext, requirePermission('admin:manage'), async (req, res, next) => {
  try {
    const settings = await prisma.setting.findMany({ where: { companyId: req.ctx!.companyId } });
    res.json({ data: settings });
  } catch (err) {
    next(err);
  }
});

router.put('/settings', requireCompanyContext, requirePermission('admin:manage'), async (req, res, next) => {
  try {
    const schema = z.object({ key: z.string().min(1), value: z.any() });
    const { key, value } = schema.parse(req.body);
    const setting = await prisma.setting.upsert({
      where: { companyId_key: { companyId: req.ctx!.companyId, key } },
      update: { value },
      create: { companyId: req.ctx!.companyId, key, value },
    });
    res.json({ data: setting });
  } catch (err) {
    next(err);
  }
});

// Audit Logs
router.get('/audit-logs', requireCompanyContext, requirePermission('audit:read'), async (req, res, next) => {
  try {
    const { page, limit, skip, search, fromDate, toDate } = parsePagination(req);
    const entityType = typeof req.query.entityType === 'string' ? req.query.entityType : undefined;

    const where = {
      companyId: req.ctx!.companyId,
      ...(entityType ? { entityType } : {}),
      ...(search
        ? {
            OR: [
              { entityType: { contains: search, mode: 'insensitive' as const } },
              { action: { contains: search, mode: 'insensitive' as const } },
              { entityId: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
      ...(fromDate || toDate
        ? {
            createdAt: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
    };

    const [logs, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.auditLog.count({ where }),
    ]);

    res.json(paginatedResponse(logs, total, page, limit));
  } catch (err) {
    next(err);
  }
});

export default router;
