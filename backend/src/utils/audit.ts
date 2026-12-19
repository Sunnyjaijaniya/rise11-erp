import { Prisma } from '@prisma/client';

export interface AuditParams {
  companyId?: string | null;
  branchId?: string | null;
  financialYearId?: string | null;
  userId: string;
  entityType: string;
  entityId: string;
  action: string;
  beforeData?: unknown;
  afterData?: unknown;
  ipAddress?: string;
}

export async function writeAuditLog(
  tx: Prisma.TransactionClient,
  params: AuditParams
): Promise<void> {
  await tx.auditLog.create({
    data: {
      companyId: params.companyId ?? null,
      branchId: params.branchId ?? null,
      financialYearId: params.financialYearId ?? null,
      userId: params.userId,
      entityType: params.entityType,
      entityId: params.entityId,
      action: params.action,
      beforeData: params.beforeData ? (params.beforeData as Prisma.InputJsonValue) : undefined,
      afterData: params.afterData ? (params.afterData as Prisma.InputJsonValue) : undefined,
      ipAddress: params.ipAddress,
    },
  });
}

export async function createNotification(
  tx: Prisma.TransactionClient,
  params: {
    companyId: string;
    userId?: string;
    title: string;
    message: string;
    type?: 'INFO' | 'WARNING' | 'SUCCESS' | 'ALERT';
    entityType?: string;
    entityId?: string;
  }
): Promise<void> {
  await tx.notification.create({
    data: {
      companyId: params.companyId,
      userId: params.userId,
      title: params.title,
      message: params.message,
      type: params.type ?? 'INFO',
      entityType: params.entityType,
      entityId: params.entityId,
    },
  });
}
