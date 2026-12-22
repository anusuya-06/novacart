export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 48;

export interface PageParams {
  page: number;
  limit: number;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Clamps raw query values into safe pagination params. */
export function paginateParams(
  pageRaw: unknown,
  limitRaw: unknown,
  defaultLimit = DEFAULT_LIMIT,
): PageParams {
  const page = Math.max(1, Math.trunc(Number(pageRaw)) || 1);
  const limitRawNum = Math.trunc(Number(limitRaw)) || defaultLimit;
  const limit = Math.min(MAX_LIMIT, Math.max(1, limitRawNum));
  return { page, limit };
}

export function paginate<T>(items: T[], total: number, page: number, limit: number): Paginated<T> {
  return {
    items,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}
