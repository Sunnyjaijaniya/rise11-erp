import { DocType, Prisma } from '@prisma/client';

export async function generateDocNumber(
  tx: Prisma.TransactionClient,
  companyId: string,
  financialYearId: string,
  docType: DocType
): Promise<string> {
  const [company, fy] = await Promise.all([
    tx.company.findUniqueOrThrow({ where: { id: companyId }, select: { code: true } }),
    tx.financialYear.findUniqueOrThrow({ where: { id: financialYearId }, select: { code: true } }),
  ]);

  const prefix = `${company.code}/${fy.code}/${docType}`;

  const seq = await tx.documentSequence.upsert({
    where: {
      companyId_financialYearId_docType: {
        companyId,
        financialYearId,
        docType,
      },
    },
    update: {
      lastNumber: { increment: 1 },
    },
    create: {
      companyId,
      financialYearId,
      docType,
      prefix,
      lastNumber: 1,
    },
  });

  const padded = String(seq.lastNumber).padStart(4, '0');
  return `${seq.prefix}/${padded}`;
}
