/**
 * Sort orders for setup lists, shared by the build (default order in the
 * HTML) and the filter island (re-sorting in the browser), so both agree.
 */

/** The first is the default (decided 2026-12-17: stars). */
export const SORTS = [
  { key: 'stars', label: 'Most stars' },
  { key: 'updated', label: 'Recently updated' },
  { key: 'added', label: 'Recently added' },
  { key: 'name', label: 'Name (A–Z)' },
] as const;

export type SortKey = (typeof SORTS)[number]['key'];
export const DEFAULT_SORT: SortKey = 'stars';

export function isSortKey(value: string | null | undefined): value is SortKey {
  return SORTS.some((s) => s.key === value);
}

/** What a setup is sorted by. Dates are ISO strings, so they compare as text. */
export interface Sortable {
  name: string;
  stars?: number;
  pushedAt?: string;
  addedAt?: string;
}

const byName = (a: Sortable, b: Sortable) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });

/** Highest first; missing values last whatever the direction; ties by name. */
const descending =
  <K extends 'stars' | 'pushedAt' | 'addedAt'>(field: K) =>
  (a: Sortable, b: Sortable) => {
    const x = a[field];
    const y = b[field];
    if (x === undefined || y === undefined) return x === y ? byName(a, b) : x === undefined ? 1 : -1;
    return x < y ? 1 : x > y ? -1 : byName(a, b);
  };

const COMPARE: Record<SortKey, (a: Sortable, b: Sortable) => number> = {
  stars: descending('stars'),
  updated: descending('pushedAt'),
  added: descending('addedAt'),
  name: byName,
};

export function compareBy(key: SortKey): (a: Sortable, b: Sortable) => number {
  return COMPARE[key];
}
