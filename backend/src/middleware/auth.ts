import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { AppError } from './errorHandler';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  isSuperAdmin: boolean;
  defaultCompanyId: string | null;
}

export interface CompanyContext {
  companyId: string;
  branchId: string;
  financialYearId: string;
  permissions: Set<string>;
  roleCodes: string[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      ctx?: CompanyContext;
    }
  }
}

interface JwtPayload {
  sub: string;
  email: string;
}

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const queryToken = typeof req.query.token === 'string' ? req.query.token : undefined;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : queryToken;

    if (!token) {
      throw new AppError('Authentication required', 401);
    }

    const decoded = jwt.verify(token, env.jwtSecret) as JwtPayload;
    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      select: {
        id: true,
        email: true,
        name: true,
        isSuperAdmin: true,
        isActive: true,
        defaultCompanyId: true,
      },
    });

    if (!user || !user.isActive) {
      throw new AppError('Invalid or inactive user account', 401);
    }

    req.user = {
      id: user.id,
      email: user.email,
      name: user.name,
      isSuperAdmin: user.isSuperAdmin,
      defaultCompanyId: user.defaultCompanyId,
    };
    next();
  } catch (err) {
    if (err instanceof AppError) {
      next(err);
      return;
    }
    next(new AppError('Invalid or expired authentication token', 401));
  }
}

export async function requireCompanyContext(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required', 401);
    }

    const headerCompanyId = req.headers['x-company-id'] as string | undefined;
    const headerBranchId = req.headers['x-branch-id'] as string | undefined;
    const headerFyId = req.headers['x-financial-year-id'] as string | undefined;

    let companyId = headerCompanyId || req.user.defaultCompanyId || '';

    const userRoles = await prisma.userCompanyRole.findMany({
      where: {
        userId: req.user.id,
        isActive: true,
        ...(companyId ? { companyId } : {}),
      },
      include: {
        role: {
          include: {
            permissions: {
              include: { permission: true },
            },
          },
        },
      },
    });

    if (!companyId) {
      if (userRoles.length > 0) {
        companyId = userRoles[0].companyId;
      } else if (req.user.isSuperAdmin) {
        const firstCompany = await prisma.company.findFirst({ where: { isActive: true } });
        if (!firstCompany) throw new AppError('No active company configured', 400);
        companyId = firstCompany.id;
      } else {
        throw new AppError('No company access assigned to this user', 403);
      }
    }

    // Enforce multi-company isolation
    if (!req.user.isSuperAdmin) {
      const hasAccess = userRoles.some((r) => r.companyId === companyId);
      if (!hasAccess) {
        throw new AppError('Access denied for the selected company', 403);
      }
    }

    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true, isActive: true },
    });
    if (!company || !company.isActive) {
      throw new AppError('Selected company is inactive or not found', 403);
    }

    // Resolve Branch (must belong to companyId)
    let branchId = headerBranchId || '';
    if (branchId) {
      const branch = await prisma.branch.findFirst({
        where: { id: branchId, companyId, isActive: true },
      });
      if (!branch) throw new AppError('Invalid branch for selected company', 400);
    } else {
      const assignedBranchId = userRoles.find((r) => r.companyId === companyId && r.branchId)?.branchId;
      if (assignedBranchId) {
        branchId = assignedBranchId;
      } else {
        const defaultBranch = await prisma.branch.findFirst({
          where: { companyId, isActive: true },
          orderBy: { createdAt: 'asc' },
        });
        if (!defaultBranch) throw new AppError('No active branch found for company', 400);
        branchId = defaultBranch.id;
      }
    }

    // Resolve Financial Year (must belong to companyId)
    let financialYearId = headerFyId || '';
    if (financialYearId) {
      const fy = await prisma.financialYear.findFirst({
        where: { id: financialYearId, companyId },
      });
      if (!fy) throw new AppError('Invalid financial year for selected company', 400);
    } else {
      const activeFy = await prisma.financialYear.findFirst({
        where: { companyId, isActive: true },
        orderBy: { startDate: 'desc' },
      });
      if (!activeFy) throw new AppError('No active financial year found for company', 400);
      financialYearId = activeFy.id;
    }

    const permissions = new Set<string>();
    const roleCodes: string[] = [];
    for (const ucr of userRoles.filter((r) => r.companyId === companyId)) {
      roleCodes.push(ucr.role.code);
      for (const rp of ucr.role.permissions) {
        permissions.add(rp.permission.code);
      }
    }

    req.ctx = {
      companyId,
      branchId,
      financialYearId,
      permissions,
      roleCodes,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requirePermission(permissionCode: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user || !req.ctx) {
      next(new AppError('Authentication and company context required', 401));
      return;
    }
    if (req.user.isSuperAdmin || req.ctx.permissions.has(permissionCode)) {
      next();
      return;
    }
    next(new AppError(`Missing required permission: ${permissionCode}`, 403));
  };
}

export function requireSuperAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user?.isSuperAdmin) {
    next(new AppError('Super-admin privileges required', 403));
    return;
  }
  next();
}
