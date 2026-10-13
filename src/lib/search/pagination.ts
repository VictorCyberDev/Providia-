import type { SearchPage } from "./types";

const boundedInt = (value: number, min: number, max: number) => Math.min(max, Math.max(min, Math.floor(Number.isFinite(value) ? value : min)));

/** Stable pagination contract for M6 and future APIs. M5 does not add pagination controls to the public UI. */
export function paginateSearchItems<T>(items: T[], page = 1, pageSize = 24): SearchPage<T> {
  const size = boundedInt(pageSize, 1, 100);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / size));
  const current = boundedInt(page, 1, totalPages);
  const start = (current - 1) * size;
  return {
    items: items.slice(start, start + size),
    page: current,
    pageSize: size,
    totalItems,
    totalPages,
    hasPrevious: current > 1,
    hasNext: current < totalPages,
  };
}
