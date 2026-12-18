/**
 * Checks every built page (dist/) against the page size budget.
 *
 *   npm run build && npm run budget
 *
 * Fails if any page is over budget, warns from 70%. Run in CI after the build.
 * See src/lib/budget.ts for the budget and why it matters.
 */
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { BUDGET, budgetShare, measurePage, verdict } from '../src/lib/budget.ts';

const dist = join(import.meta.dirname, '..', 'dist');
const files = (await readdir(dist, { recursive: true })).filter((f) => f.endsWith('.html')).map((f) => join(dist, f));
if (files.length === 0) {
  console.error('No pages in dist/. Run npm run build first.');
  process.exit(2);
}

const pages = await Promise.all(
  files.map(async (file) => ({ page: `/${relative(dist, file)}`, size: measurePage(await readFile(file, 'utf8')) })),
);
pages.sort((a, b) => budgetShare(b.size) - budgetShare(a.size));

const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
const pct = (share: number) => `${Math.round(share * 100)}%`;
const line = ({ page, size }: (typeof pages)[number]) =>
  `${page}: ${kb(size.gzip)} gzip (${kb(size.brotli)} brotli), ${size.elements.toLocaleString('en')} elements, ${pct(budgetShare(size))} of budget`;

console.log(`Budget per page: ${kb(BUDGET.compressedBytes)} compressed, ${BUDGET.elements.toLocaleString('en')} elements.`);
console.log(`Largest of ${pages.length} pages:`);
for (const page of pages.slice(0, 3)) console.log(`  ${line(page)}`);

const over = pages.filter((p) => verdict(p.size) === 'over');
const warn = pages.filter((p) => verdict(p.size) === 'warn');
for (const page of warn) console.warn(`Warning, nearing budget: ${line(page)}`);
if (over.length > 0) {
  for (const page of over) console.error(`Over budget: ${line(page)}`);
  console.error('\nTime to render the home list in pages with a JSON index (website-ux.md section 7).');
  process.exit(1);
}
