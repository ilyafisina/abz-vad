import { z } from 'zod';

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(1000).default(30),
  search: z.string().trim().max(100).optional(),
});

export function pageArgs(p: { page: number; pageSize: number }) {
  return { skip: (p.page - 1) * p.pageSize, take: p.pageSize };
}

/** Даты периода: dateTo включительно (до конца дня). */
export function periodFilter(dateFrom?: string, dateTo?: string) {
  if (!dateFrom && !dateTo) return undefined;
  const filter: { gte?: Date; lt?: Date } = {};
  if (dateFrom) filter.gte = new Date(`${dateFrom}T00:00:00.000Z`);
  if (dateTo) {
    const to = new Date(`${dateTo}T00:00:00.000Z`);
    to.setUTCDate(to.getUTCDate() + 1);
    filter.lt = to;
  }
  return filter;
}

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Формат даты YYYY-MM-DD');
