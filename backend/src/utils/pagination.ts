export interface Pagination {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
}

const MAX_PAGE_SIZE = 100;

/** Reads ?page and ?pageSize with safe bounds so one request can never ask for the whole table. */
export function parsePagination(query: Record<string, unknown>, defaultSize = 25): Pagination {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Number(query.pageSize) || defaultSize));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

/** Page details returned with every paginated list. */
export const pageMeta = (p: Pagination, total: number) => ({
  page: p.page,
  pageSize: p.pageSize,
  total,
  totalPages: Math.max(1, Math.ceil(total / p.pageSize)),
});
