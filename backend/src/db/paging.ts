import { pageOf, type PageResponse } from '../dto/page.js';
import type { Paging } from '../http/params.js';
import { query, scalar, type Row } from './db.js';

/**
 * Runs `select` (a query without ORDER BY or LIMIT) as one page in the given order, along
 * with the total count the page envelope reports.
 */
export async function pagedQuery<T extends Row>(
  select: string,
  params: unknown[],
  orderBy: string,
  paging: Paging,
): Promise<PageResponse<T>> {
  const limitIndex = params.length + 1;
  const rows = await query<T>(`${select} order by ${orderBy} limit $${limitIndex} offset $${limitIndex + 1}`, [
    ...params,
    paging.pageSize,
    paging.page * paging.pageSize,
  ]);
  const total =
    paging.page === 0 && rows.length < paging.pageSize
      ? rows.length
      : await scalar(`select count(*) from (${select}) as counted`, params);
  return pageOf(rows, paging.page, paging.pageSize, total);
}
