/**
 * Checks every repo and website link in data/.
 *
 *   npm run link-check
 *   npm run link-check -- --report links.md    also write a markdown report (for the issue)
 *
 * Exits 1 if any link is dead. Links that can't be confirmed (timeouts, rate
 * limits, bot protection) are reported but don't fail.
 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { loadDataset } from '../src/lib/data.ts';
import { checkUrl, mapLimit } from '../src/lib/links.ts';
import { codeBlock } from '../src/lib/validate.ts';

const root = join(import.meta.dirname, '..');
const { values } = parseArgs({ options: { report: { type: 'string' } } });

const { entries, problems } = await loadDataset(join(root, 'data'));
if (problems.length > 0) {
  for (const { file, message } of problems) console.error(`${file}: ${message}`);
  console.error('\nFix the data problems above first (npm run validate).');
  process.exit(2);
}

const targets = entries.flatMap(({ file, entry }) => [
  { file, field: 'repo', url: entry.repo },
  ...(entry.website ? [{ file, field: 'website', url: entry.website }] : []),
]);
const results = await mapLimit(targets, 8, (target) => checkUrl(target.url, { retries: 2 }));

const dead: string[] = [];
const unknown: string[] = [];
results.forEach((result, index) => {
  const { file, field } = targets[index]!;
  if (result.state === 'dead') dead.push(`${file}  ${field}: ${result.url} (${result.reason})`);
  if (result.state === 'unknown') unknown.push(`${file}  ${field}: ${result.url} (${result.reason})`);
});

console.log(`Checked ${targets.length} links: ${dead.length} dead, ${unknown.length} unconfirmed.`);
for (const line of dead) console.log(`DEAD     ${line}`);
for (const line of unknown) console.log(`UNKNOWN  ${line}`);

if (values.report) {
  const sections = [
    `The scheduled link check found **${dead.length} dead** ${dead.length === 1 ? 'link' : 'links'} out of ${targets.length}.`,
    'Each entry below should be updated (if the repo moved) or removed.',
    codeBlock(dead.join('\n')),
  ];
  if (unknown.length > 0) {
    sections.push(
      `${unknown.length} more could not be confirmed (often temporary), listed for reference:`,
      codeBlock(unknown.join('\n')),
    );
  }
  await writeFile(values.report, `${sections.join('\n\n')}\n`);
}

process.exitCode = dead.length > 0 ? 1 : 0;
