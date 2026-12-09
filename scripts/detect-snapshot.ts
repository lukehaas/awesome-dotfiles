/**
 * Records real repos as test fixtures and updates the expected detection
 * results that the snapshot test (src/lib/detect.snapshot.test.ts) checks.
 *
 *   npm run detect:snapshot                        record new entries, then update expected.json
 *   npm run detect:snapshot -- --refresh slug      re-record one entry's repo (repeatable)
 *   npm run detect:snapshot -- --refresh-all       re-record every repo
 *   npm run detect:snapshot -- --catalog-only      what the detect workflow runs (see below)
 *
 * Run it after changing the detector code (src/lib/detect.ts) and review the
 * printed changes and the diff of src/test/repos/expected.json before
 * committing. Re-record a repo when it has changed shape, or when a new content
 * rule needs lines the fixture didn't keep. Fixtures of removed entries are
 * deleted.
 *
 * --catalog-only accepts changes only when data/tools.yml changed since the
 * snapshot (that change was reviewed in its PR comment). If results changed
 * with the same catalog, the detector code changed without a snapshot update:
 * nothing is written and it exits 1, so a regression is never accepted silently.
 * A repo that can't be fetched is reported but not fatal: it's retried next run.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { CATALOG_FILE, loadDataset } from '../src/lib/data.ts';
import { compareDetections, formatChange } from '../src/lib/detect-changes.ts';
import { compileCatalog } from '../src/lib/detect.ts';
import { listRepoFiles } from '../src/lib/git.ts';
import { mapLimit } from '../src/lib/links.ts';
import {
  catalogFingerprint,
  detectFixtures,
  listFixtureSlugs,
  readExpected,
  readFixture,
  recordFixture,
  removeFixture,
  writeExpected,
  writeFixture,
} from '../src/lib/repo-fixtures.ts';
import { DEFAULT_CLONE_CACHE } from '../src/lib/scan.ts';

const { values } = parseArgs({
  options: {
    refresh: { type: 'string', multiple: true, default: [] },
    'refresh-all': { type: 'boolean', default: false },
    'catalog-only': { type: 'boolean', default: false },
    cache: { type: 'string', default: DEFAULT_CLONE_CACHE },
  },
});

const dataDir = join(import.meta.dirname, '..', 'data');
const { catalog, entries, problems } = await loadDataset(dataDir);
if (problems.length > 0 || catalog === null) {
  for (const { file, message } of problems) console.error(`${file}: ${message}`);
  console.error('\nFix the data problems above first (npm run validate).');
  process.exit(2);
}
const unknown = values.refresh.filter((slug) => !entries.some((e) => e.slug === slug));
if (unknown.length) {
  console.error(`No entry named ${unknown.map((s) => `"${s}"`).join(', ')}.`);
  process.exit(2);
}
const tools = compileCatalog(catalog);
const name = (slug: string) => catalog.tools[slug]?.name ?? catalog.os[slug] ?? slug;
const fingerprint = catalogFingerprint(await readFile(join(dataDir, CATALOG_FILE), 'utf8'));
const before = await readExpected();

// Existing fixtures under the current rules, before anything is recorded: in
// --catalog-only mode these must match unless the catalog changed.
if (values['catalog-only'] && before.catalog === fingerprint) {
  const current = await detectFixtures(tools);
  const unreviewed = compareDetections(before.entries, current).filter((change) => change.kind === 'changed');
  if (unreviewed.length) {
    console.error('Detection changed on recorded repos without a change to data/tools.yml:');
    console.error(unreviewed.map((change) => formatChange(change, name)).join('\n'));
    console.error('\nThe detector code changed without a snapshot update. Run `npm run detect:snapshot`, review and commit.');
    process.exit(1);
  }
}

const existing = new Set(await listFixtureSlugs());
const needsRecording = async (slug: string, repo: string) =>
  values['refresh-all'] || values.refresh.includes(slug) || !existing.has(slug) || (await readFixture(slug)).repo !== repo;

const failures: string[] = [];
await mapLimit(entries, 4, async ({ slug, entry }) => {
  if (!(await needsRecording(slug, entry.repo))) return;
  try {
    const repo = await listRepoFiles(entry.repo, values.cache);
    await writeFixture(slug, await recordFixture(repo, entry.repo, tools));
    console.log(`recorded ${slug} @ ${repo.commit.slice(0, 7)} (${repo.files.length} files)`);
  } catch (error) {
    failures.push(`! ${slug}: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`);
  }
});
for (const slug of existing) {
  if (!entries.some((e) => e.slug === slug)) {
    await removeFixture(slug);
    console.log(`removed ${slug} (no longer an entry)`);
  }
}

const after = await detectFixtures(tools);
await writeExpected({ catalog: fingerprint, entries: after });

const changes = compareDetections(before.entries, after);
console.log(changes.length ? `\n${changes.map((c) => formatChange(c, name)).join('\n')}` : '\nNo changes to expected results.');
if (changes.some((c) => c.drastic)) console.log('\nSome entries lost most of their tools: check these before committing.');
if (failures.length) {
  // In the workflow a repo that can't be fetched is retried next run (its fixture is still missing), so it isn't a failure there.
  console.error(`\n${failures.join('\n')}`);
  if (!values['catalog-only']) process.exit(1);
}
