// Every list a tool returns is bounded: an answer an agent has to read is useless if it is the whole repository.
// A page says how much there is and where the next page starts, so the rest can be asked for.

export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 500;

export interface Page<T> {
  items: T[];
  /** How many there are in all, not only in this page. */
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
  /** Where the next page starts, when there is one. */
  nextOffset?: number;
}

/** `items[offset ... offset + limit)`, with the count of everything and where the next page is. */
export function pageOf<T>(items: readonly T[], offset = 0, limit = DEFAULT_LIMIT): Page<T> {
  const size = Math.min(Math.max(1, Math.trunc(limit)), MAX_LIMIT);
  const from = Math.min(Math.max(0, Math.trunc(offset)), items.length);
  const slice = items.slice(from, from + size);
  const hasMore = from + slice.length < items.length;
  const page: Page<T> = { items: slice, total: items.length, offset: from, limit: size, hasMore };
  if (hasMore) page.nextOffset = from + slice.length;
  return page;
}

/** A page whose items were cut out of a longer list by someone else: `total` is the length of the whole list. */
export function pageOfSlice<T>(items: readonly T[], total: number, offset = 0, limit = DEFAULT_LIMIT): Page<T> {
  const size = Math.min(Math.max(1, Math.trunc(limit)), MAX_LIMIT);
  const from = Math.min(Math.max(0, Math.trunc(offset)), total);
  const hasMore = from + items.length < total;
  const page: Page<T> = { items: [...items], total, offset: from, limit: size, hasMore };
  if (hasMore) page.nextOffset = from + items.length;
  return page;
}
