/**
 * Detects the tools each entry's repo configures and updates data/detected.json.
 *
 *   npm run detect                 scan entries that are new, moved, or whose repo has new commits
 *   npm run detect -- --all        rescan everything
 *   npm run detect -- --only slug  scan one entry and print the result (writes nothing)
 *
 * Everything is rescanned when the rules change (data/tools.yml or the detector code). Repos are cloned
 * without a working tree (file list only) and nothing from them is run.
 * A repo that can't be scanned keeps its previous result.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { CATALOG_FILE, loadDataset } from '../src/lib/data.ts';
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
let scanned = 0;
for (const { slug, result, error } of outcomes) {
  const prev = previous.entries[slug];
  if (result) {
    scanned++;
    next.entries[slug] = result;
    const before = new Set(prev?.tools ?? []);
    const added = result.tools.filter((t) => !before.has(t));
    const removed = [...before].filter((t) => !result.tools.includes(t));
    if (!prev) console.log(`+ ${slug}: ${result.tools.map(name).join(', ')}`);
    else if (added.length || removed.length) {
      console.log(`~ ${slug}: ${[...added.map((t) => `+${name(t)}`), ...removed.map((t) => `-${name(t)}`)].join(' ')}`);
    }
  } else if (prev) {
    next.entries[slug] = prev;
    if (error) console.warn(`! ${slug}: kept previous result, scan failed: ${error}`);
  } else if (error) {
    console.warn(`! ${slug}: scan failed: ${error}`);
  }
}

const pruned = Object.keys(previous.entries).filter((slug) => !entries.some((e) => e.slug === slug));
for (const slug of pruned) console.log(`- ${slug}: entry removed`);

const failed = outcomes.filter((o) => o.error).length;
const unchanged = outcomes.filter((o) => o.skipped).length;
const output = serializeDetected(next);
const current = await readFile(join(dataDir, DETECTED_FILE), 'utf8').catch(() => '');
if (output !== current) await writeFile(join(dataDir, DETECTED_FILE), output);

console.log(
  `\n${entries.length} entries: ${scanned} scanned, ${unchanged} unchanged, ${failed} failed.` +
    (output !== current ? ` ${DETECTED_FILE} updated.` : ` ${DETECTED_FILE} already up to date.`),
);
