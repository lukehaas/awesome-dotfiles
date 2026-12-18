/**
 * Page size budget (website-ux.md section 10). Every built page must stay
 * under it; nearing it on the home page is the trigger to move the list to
 * a first-page-plus-JSON-index setup (section 7).
 */
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

export interface Budget {
  /** Compressed transfer size in bytes (gzip: larger than brotli, so the safe side). */
  compressedBytes: number;
  /** Elements in the page; past tens of thousands, phones slow down rendering and scrolling. */
  elements: number;
}

export const BUDGET: Budget = { compressedBytes: 100 * 1024, elements: 30_000 };
/** Share of the budget at which a page gets a warning. */
export const WARN_AT = 0.7;

export interface PageSize {
  bytes: number;
  gzip: number;
  brotli: number;
  elements: number;
}

/** Counts start tags; fine for our own output (no inline scripts or comments with markup). */
export function measurePage(html: string): PageSize {
  const buffer = Buffer.from(html);
  return {
    bytes: buffer.length,
    gzip: gzipSync(buffer, { level: 9 }).length,
    brotli: brotliCompressSync(buffer, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length,
    elements: html.match(/<[a-zA-Z][^\s/>]*/g)?.length ?? 0,
  };
}

export type Verdict = 'ok' | 'warn' | 'over';

/** The worse of the two measures, as a share of the budget. */
export function budgetShare(size: PageSize, budget: Budget = BUDGET): number {
  return Math.max(size.gzip / budget.compressedBytes, size.elements / budget.elements);
}

export function verdict(size: PageSize, budget: Budget = BUDGET): Verdict {
  const share = budgetShare(size, budget);
  return share > 1 ? 'over' : share >= WARN_AT ? 'warn' : 'ok';
}
