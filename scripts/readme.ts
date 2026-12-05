/**
 * Generates README.md from templates/README.md and data/.
 *
 *   npm run readme              write README.md
 *   npm run readme -- --check   exit 1 if README.md is out of date (writes nothing)
 *
 * Refuses to generate from invalid data.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { loadDataset } from '../src/lib/data.ts';
import { renderReadme } from '../src/lib/readme.ts';

const root = join(import.meta.dirname, '..');
const readmePath = join(root, 'README.md');

const { values } = parseArgs({ options: { check: { type: 'boolean', default: false } } });

const { catalog, entries, problems } = await loadDataset(join(root, 'data'));
// catalog is null only when it failed validation, which is also reported in problems.
if (problems.length > 0 || catalog === null) {
  for (const { file, message } of problems) console.error(`${file}: ${message}`);
  console.error('\nREADME not generated: fix the data problems above (npm run validate).');
  process.exit(1);
}

const template = await readFile(join(root, 'templates', 'README.md'), 'utf8');
const readme = renderReadme(template, entries);
const current = await readFile(readmePath, 'utf8').catch(() => '');

if (values.check) {
  if (current !== readme) {
    console.error('README.md is out of date. Run: npm run readme');
    process.exit(1);
  }
  console.log('README.md is up to date.');
} else if (current === readme) {
  console.log(`README.md is already up to date (${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}).`);
} else {
  await writeFile(readmePath, readme);
  console.log(`README.md written (${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}).`);
}
