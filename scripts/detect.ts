/**
 * Detects the tools each entry's repo configures and updates data/detected.json.
 *
 *   npm run detect                 scan entries that are new, moved, or whose repo has new commits
 *   npm run detect -- --all        rescan everything
 *   npm run detect -- --only slug  scan one entry and print the result (writes nothing)
 *
 *   --summary <file>  write the list of changes as plain text (the detect workflow's commit message body)
 *   --review <file>   write a markdown report when an entry lost most of its tools; no file otherwise
 *
 * Everything is rescanned when the rules change (data/tools.yml or the detector code). Repos are cloned
 * without a working tree (file list only) and nothing from them is run.
 * A repo that can't be scanned keeps its previous result.
 */
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { CATALOG_FILE, loadDataset } from '../src/lib/data.ts';
import { compareDetections, formatChange, type DetectionChange } from '../src/lib/detect-changes.ts';
import { compileCatalog } from '../src/lib/detect.ts';
import { DETECTED_FILE, loadDetected, rulesHash, serializeDetected, type DetectedEntry } from '../src/lib/detected.ts';
import { remoteHead } from '../src/lib/git.ts';
import { mapLimit } from '../src/lib/links.ts';
import { DEFAULT_CLONE_CACHE, scanRepo } from '../src/lib/scan.ts';

const root = join(import.meta.dirname, '..');
const dataDir = join(root, 'data');
const { values } = parseArgs({
  options: {
    all: { type: 'boolean', default: false },
    only: { type: 'string' },
    cache: { type: 'string', default: DEFAULT_CLONE_CACHE },
    summary: { type: 'string' },
    review: { type: 'string' },
  },
});

const { catalog, entries, problems } = await loadDataset(dataDir);
if (problems.length > 0 || catalog === null) {
  for (const { file, message } of problems) console.error(`${file}: ${message}`);
  console.error('\nFix the data problems above first (npm run validate).');
  process.exit(2);
}
const tools = compileCatalog(catalog);
const name = (slug: string) => catalog.tools[slug]?.name ?? catalog.os[slug] ?? slug;

if (values.only) {
  const loaded = entries.find((e) => e.slug === values.only);
  if (!loaded) throw new Error(`No entry "${values.only}"`);
  const result = await scanRepo(loaded.entry.repo, tools, { cacheDir: values.cache });
  console.log(`${loaded.slug}  ${result.repo}  @ ${result.commit.slice(0, 7)}`);
  console.log(`  os:    ${result.os.map(name).join(', ')}`);
  console.log(`  tools: ${result.tools.map(name).join(', ')}`);
  process.exit(0);
}

const hash = rulesHash(
  await readFile(join(dataDir, CATALOG_FILE), 'utf8'),
  await readFile(join(root, 'src/lib/detect.ts'), 'utf8'),
);
const previous = await loadDetected(dataDir);
const rescanAll = values.all || previous.rules !== hash;
if (rescanAll && !values.all) console.log('Detection rules changed: rescanning everything.');

type Outcome = { slug: string; result?: DetectedEntry; skipped?: boolean; error?: string };

const outcomes: Outcome[] = await mapLimit(entries, 4, async ({ slug, entry }) => {
  const prev = previous.entries[slug];
  try {
    let head: string | undefined;
    if (!rescanAll && prev && prev.repo === entry.repo) {
      head = await remoteHead(entry.repo);
      if (head === prev.commit) return { slug, skipped: true };
    }
    return { slug, result: await scanRepo(entry.repo, tools, { cacheDir: values.cache, expectedCommit: head }) };
  } catch (error) {
    return { slug, error: error instanceof Error ? error.message.split('\n')[0] : String(error) };
  }
});

const next: typeof previous = { rules: hash, entries: {} };
const failures: string[] = [];
for (const { slug, result, error } of outcomes) {
  const prev = previous.entries[slug];
  if (result) next.entries[slug] = result;
  else if (prev) next.entries[slug] = prev;
  if (error) failures.push(`! ${slug}: scan failed${prev ? ', kept previous result' : ''}: ${error}`);
}

const changes = compareDetections(previous.entries, next.entries);
const lines = [...changes.map((change) => formatChange(change, name)), ...failures];
if (lines.length) console.log(lines.join('\n'));

const scanned = outcomes.filter((o) => o.result).length;
const unchanged = outcomes.filter((o) => o.skipped).length;
const output = serializeDetected(next);
const current = await readFile(join(dataDir, DETECTED_FILE), 'utf8').catch(() => '');
if (output !== current) await writeFile(join(dataDir, DETECTED_FILE), output);

console.log(
  `\n${entries.length} entries: ${scanned} scanned, ${unchanged} unchanged, ${failures.length} failed.` +
    (output !== current ? ` ${DETECTED_FILE} updated.` : ` ${DETECTED_FILE} already up to date.`),
);

const drastic = changes.filter((change) => change.drastic);
if (drastic.length) {
  const which = drastic.length === 1 ? '1 entry lost most of its tools' : `${drastic.length} entries lost most of their tools`;
  console.log(`\n${which}: worth a look.`);
}
if (values.summary) await writeFile(values.summary, lines.length ? `${lines.join('\n')}\n` : '');
if (values.review) {
  if (drastic.length) await writeFile(values.review, reviewReport(drastic));
  else await rm(values.review, { force: true });
}

/** Markdown for the review issue: what each entry lost, with a link to look at the repo. */
function reviewReport(changes: DetectionChange[]): string {
  const blocks = changes.map((change) => {
    const repo = next.entries[change.slug]!.repo;
    return [
      `### ${change.slug}`,
      '',
      `Repo: ${repo}`,
      '',
      '```text',
      `before: ${change.before!.tools.map(name).join(', ')}`,
      `now:    ${change.after!.tools.map(name).join(', ') || '(no tools)'}`,
      '```',
    ].join('\n');
  });
  return [
    'The latest detection run found entries that lost most of their tools. Usually the repo was restructured, emptied or moved somewhere else; sometimes it is a gap in the detection rules.',
    '',
    'For each one, check the repo and then: fix the rules or `data/tools.yml`, add `tools` / `ignore` to the entry, or remove the entry if the repo no longer qualifies. Close this issue when done.',
    '',
    ...blocks.flatMap((block) => [block, '']),
  ].join('\n');
}
