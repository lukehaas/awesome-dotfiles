/**
 * Fetches repo stats for every entry into data/stats.json: stars, last push,
 * archived, owner avatar, and the date the entry was added.
 *
 *   GITHUB_TOKEN=... npm run stats
 *
 * Run monthly and after new entries by .github/workflows/stats.yml. Needs the
 * full git history for "date added" (the workflow checks out with
 * fetch-depth 0); dates already recorded are kept, so only new entries need it.
 *
 * Only github.com repos have stats for now. A repo GitHub can't return this
 * time keeps its previous stats; if every request fails (a bad token, an
 * outage), nothing is written and the run fails.
 */
import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { DOTFILES_DIR, ENTRY_EXTENSION, loadDataset } from '../src/lib/data.ts';
import {
  githubRepo,
  loadStats,
  parseStatsResponse,
  serializeStats,
  STATS_FILE,
  statsQuery,
  type GitHubRepo,
  type StatsEntry,
  type StatsFile,
} from '../src/lib/stats.ts';

const BATCH_SIZE = 50;
const GRAPHQL_URL = 'https://api.github.com/graphql';

const run = promisify(execFile);
const root = join(import.meta.dirname, '..');
const dataDir = join(root, 'data');

const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;
if (!token) {
  console.error('Set GITHUB_TOKEN (any token can read public repos; locally: GITHUB_TOKEN=$(gh auth token) npm run stats).');
  process.exit(2);
}

const { entries, problems } = await loadDataset(dataDir);
if (problems.length > 0) {
  for (const { file, message } of problems) console.error(`${file}: ${message}`);
  console.error('\nFix the data problems above first (npm run validate).');
  process.exit(2);
}
const previous = await loadStats(dataDir);
const today = new Date().toISOString().slice(0, 10);

/** The day an entry's file was first committed, following renames; undefined if it isn't committed yet. */
async function addedDate(slug: string): Promise<string | undefined> {
  const file = `data/${DOTFILES_DIR}/${slug}${ENTRY_EXTENSION}`;
  const { stdout } = await run('git', ['log', '--diff-filter=A', '--follow', '--format=%as', '--', file], { cwd: root });
  return stdout.trim().split('\n').filter(Boolean).at(-1);
}

const shallow = (await run('git', ['rev-parse', '--is-shallow-repository'], { cwd: root })).stdout.trim() === 'true';
if (shallow) console.warn('Warning: shallow clone, so dates added for new entries may be wrong. Fetch full history first.');

const targets = entries.flatMap(({ slug, entry }) => {
  const repo = githubRepo(entry.repo);
  return repo ? [{ slug, url: entry.repo, repo }] : [];
});
const skipped = entries.length - targets.length;

async function fetchBatch(repos: GitHubRepo[]) {
  const response = await fetch(GRAPHQL_URL, {
    method: 'POST',
    headers: { authorization: `bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'awesome-dotfiles-stats' },
    body: JSON.stringify({ query: statsQuery(repos) }),
  });
  const body: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = `GitHub API ${response.status} ${response.statusText}`;
    return repos.map(() => ({ error: message }));
  }
  return parseStatsResponse(body, repos.length);
}

const next: StatsFile = { fetchedAt: today, entries: {} };
const failures: string[] = [];
let fetched = 0;

for (let start = 0; start < targets.length; start += BATCH_SIZE) {
  const batch = targets.slice(start, start + BATCH_SIZE);
  const results = await fetchBatch(batch.map((t) => t.repo));
  for (const [i, { slug, url }] of batch.entries()) {
    const result = results[i];
    const prev = previous?.entries[slug];
    if (!result || 'error' in result) {
      failures.push(`${slug}: ${result?.error ?? 'no result'}`);
      // Keep last month's numbers rather than dropping the entry to the bottom.
      if (prev && prev.repo === url) next.entries[slug] = prev;
      continue;
    }
    fetched++;
    const entry: StatsEntry = {
      repo: url,
      ...result,
      addedAt: prev?.addedAt ?? (await addedDate(slug)) ?? today,
    };
    next.entries[slug] = entry;
  }
}

if (targets.length > 0 && fetched === 0) {
  console.error(`No stats could be fetched, so nothing was written:\n  ${failures.slice(0, 5).join('\n  ')}`);
  process.exit(1);
}

await writeFile(join(dataDir, STATS_FILE), serializeStats(next));
console.log(`Stats for ${fetched} of ${targets.length} GitHub repos${skipped ? ` (${skipped} on other hosts skipped)` : ''}.`);
if (failures.length > 0) console.log(`Kept previous stats where possible for:\n  ${failures.join('\n  ')}`);
