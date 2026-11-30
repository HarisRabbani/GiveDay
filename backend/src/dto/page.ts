import type { Paging } from '../http/params.js';

/** The single pagination envelope every paginated endpoint returns. */
export interface PageResponse<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export function pageOf<T>(items: T[], page: number, pageSize: number, totalItems: number): PageResponse<T> {
  const totalPages = pageSize <= 0 ? 0 : Math.ceil(totalItems / pageSize);
  return { items, page, pageSize, totalItems, totalPages };
}

export function emptyPage<T>(page: number, pageSize: number): PageResponse<T> {
  return { items: [], page, pageSize, totalItems: 0, totalPages: 0 };
}

/** `limit`/`offset` for a page. */
export function limitOffset(paging: Paging): { limit: number; offset: number } {
  return { limit: paging.pageSize, offset: paging.page * paging.pageSize };
}

/** Maps a page's items, keeping its envelope. */
export async function mapPage<A, B>(page: PageResponse<A>, mapper: (item: A) => Promise<B> | B): Promise<PageResponse<B>> {
  const items: B[] = [];
  for (const item of page.items) {
    items.push(await mapper(item));
  }
  return { ...page, items };
}
