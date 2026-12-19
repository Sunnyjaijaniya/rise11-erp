import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { authenticate, requireCompanyContext } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { writeAuditLog } from '../utils/audit';

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

async function buildUserSessionPayload(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      phone: true,
      isSuperAdmin: true,
      isActive: true,
      defaultCompanyId: true,
      companyRoles: {
        where: { isActive: true },
        include: {
          company: {
            include: {
              branches: { where: { isActive: true }, orderBy: { code: 'asc' } },
              financialYears: { orderBy: { startDate: 'desc' } },
            },
          },
          branch: true,
          role: {
            include: {
              permissions: { include: { permission: true } },
            },
          },
        },
      },
    },
  });

  let companies;
  if (user.isSuperAdmin) {
    companies = await prisma.company.findMany({
      where: { isActive: true },
      include: {
        branches: { where: { isActive: true }, orderBy: { code: 'asc' } },
        financialYears: { orderBy: { startDate: 'desc' } },
      },
      orderBy: { code: 'asc' },
    });
  } else {
    const map = new Map<string, (typeof user.companyRoles)[0]['company']>();
    for (const cr of user.companyRoles) {
      if (cr.company.isActive) {
        map.set(cr.company.id, cr.company);
      }
    }
    companies = Array.from(map.values());
  }

  const permissionsByCompany: Record<string, string[]> = {};
  const rolesByCompany: Record<string, string[]> = {};
  for (const cr of user.companyRoles) {
    if (!permissionsByCompany[cr.companyId]) permissionsByCompany[cr.companyId] = [];
    if (!rolesByCompany[cr.companyId]) rolesByCompany[cr.companyId] = [];
    rolesByCompany[cr.companyId].push(cr.role.name);
    for (const rp of cr.role.permissions) {
      if (!permissionsByCompany[cr.companyId].includes(rp.permission.code)) {
        permissionsByCompany[cr.companyId].push(rp.permission.code);
      }
    }
  }

  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      phone: user.phone,
      isSuperAdmin: user.isSuperAdmin,
      defaultCompanyId: user.defaultCompanyId || companies[0]?.id || null,
    },
    companies,
    permissionsByCompany,
    rolesByCompany,
  };
}

router.post('/login', async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
    if (!user || !user.isActive) {
      throw new AppError('Invalid email or password', 401);
    }

    const valid = await bcrypt.compare(body.password, user.passwordHash);
    if (!valid) {
      throw new AppError('Invalid email or password', 401);
    }

    const token = jwt.sign(
      { sub: user.id, email: user.email },
      env.jwtSecret,
      { expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'] }
    );

    const session = await buildUserSessionPayload(user.id);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
      await writeAuditLog(tx, {
        companyId: session.user.defaultCompanyId,
        userId: user.id,
        entityType: 'User',
        entityId: user.id,
        action: 'LOGIN',
        ipAddress: req.ip,
      });
    });

    res.json({ token, ...session });
  } catch (err) {
    next(err);
  }
});

router.get('/me', authenticate, async (req, res, next) => {
  try {
    const session = await buildUserSessionPayload(req.user!.id);
    res.json(session);
  } catch (err) {
    next(err);
  }
});

router.post('/switch-company', authenticate, requireCompanyContext, async (req, res, next) => {
  try {
    const schema = z.object({ companyId: z.string().min(1) });
    const { companyId } = schema.parse(req.body);

    if (!req.user!.isSuperAdmin) {
      const access = await prisma.userCompanyRole.findFirst({
        where: { userId: req.user!.id, companyId, isActive: true },
      });
      if (!access) {
        throw new AppError('You do not have access to this company', 403);
      }
    }

    await prisma.user.update({
      where: { id: req.user!.id },
      data: { defaultCompanyId: companyId },
    });

    const session = await buildUserSessionPayload(req.user!.id);
    res.json(session);
  } catch (err) {
    next(err);
  }
});

router.post('/change-password', authenticate, async (req, res, next) => {
  try {
    const schema = z.object({
      currentPassword: z.string().min(4),
      newPassword: z.string().min(6),
    });
    const { currentPassword, newPassword } = schema.parse(req.body);

    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) {
      throw new AppError('Current password is incorrect', 400);
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    res.json({ message: 'Password updated successfully' });
  } catch (err) {
    next(err);
  }
});

export default router;
