import { Request } from 'express';

export interface PaginationParams {
  page: number;
  limit: number;
  skip: number;
  search?: string;
  fromDate?: Date;
  toDate?: Date;
}

export function parsePagination(req: Request): PaginationParams {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const skip = (page - 1) * limit;
  const search = typeof req.query.search === 'string' && req.query.search.trim()
    ? req.query.search.trim()
    : undefined;

  let fromDate: Date | undefined;
  let toDate: Date | undefined;

  if (typeof req.query.fromDate === 'string' && req.query.fromDate) {
    fromDate = new Date(`${req.query.fromDate}T00:00:00+05:30`);
  }
  if (typeof req.query.toDate === 'string' && req.query.toDate) {
    toDate = new Date(`${req.query.toDate}T23:59:59.999+05:30`);
  }

  return { page, limit, skip, search, fromDate, toDate };
}

export function paginatedResponse<T>(data: T[], total: number, page: number, limit: number) {
  return {
    data,
    meta: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}
