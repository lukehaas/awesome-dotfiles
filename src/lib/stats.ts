/**
 * data/stats.json: repo stats for sorting and for the cards (stars, last
 * push, archived, owner avatar, date added). Written monthly by the stats
 * workflow (scripts/stats.ts), never by hand. Builds only read it, so they
 * stay offline and deterministic.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { slugSchema } from '../schema.ts';

export const STATS_FILE = 'stats.json';

const statsEntrySchema = z.strictObject({
  /** Repo URL these stats are for; a changed URL means fetching again. */
  repo: z.string(),
  stars: z.number().int().nonnegative(),
  /** Last push to any branch, ISO date-time. */
  pushedAt: z.iso.datetime(),
  archived: z.boolean(),
  /** The repo owner's avatar on GitHub. The build downloads and serves it from our domain. */
  avatarUrl: z.url({ protocol: /^https$/ }),
  /** When the entry was added to the list: first commit of its file, ISO date. */
  addedAt: z.iso.date(),
});

export const statsFileSchema = z.strictObject({
  /** When these stats were fetched, ISO date. "Updated 3 weeks ago" is relative to this, not to the visit. */
  fetchedAt: z.iso.date(),
  entries: z.record(slugSchema, statsEntrySchema),
});

export type StatsEntry = z.infer<typeof statsEntrySchema>;
export type StatsFile = z.infer<typeof statsFileSchema>;

/** Undefined when there's no stats file yet (a fresh checkout before the first run). */
export async function loadStats(dataDir: string): Promise<StatsFile | undefined> {
  let text: string;
  try {
    text = await readFile(join(dataDir, STATS_FILE), 'utf8');
  } catch {
    return undefined;
  }
  return statsFileSchema.parse(JSON.parse(text));
}

/** Stable output (sorted keys) so the bot's commits only show real changes. */
export function serializeStats(file: StatsFile): string {
  const entries = Object.fromEntries(Object.keys(file.entries).sort().map((slug) => [slug, file.entries[slug]]));
  return `${JSON.stringify({ fetchedAt: file.fetchedAt, entries }, null, 2)}\n`;
}

/* ------------------------------------------------------------- GitHub API */

export interface GitHubRepo {
  owner: string;
  name: string;
}

const GITHUB_NAME = /^[A-Za-z0-9._-]+$/;

/** owner/name of a github.com repo URL, or undefined for other hosts. */
export function githubRepo(url: string): GitHubRepo | undefined {
  const { host, pathname } = new URL(url);
  if (host.replace(/^www\./, '').toLowerCase() !== 'github.com') return undefined;
  const [owner, name] = pathname.replace(/^\/|\/$/g, '').replace(/\.git$/, '').split('/');
  if (!owner || !name || !GITHUB_NAME.test(owner) || !GITHUB_NAME.test(name)) return undefined;
  return { owner, name };
}

/** Avatars are shown at up to 48 CSS px, so 96 covers 2x screens. */
export const AVATAR_FETCH_SIZE = 96;

/**
 * One GraphQL query for many repos, one alias each (r0, r1, ...). Owner and
 * name are checked against GitHub's allowed characters, and JSON string
 * escaping is valid GraphQL string syntax, so nothing can break the query.
 */
export function statsQuery(repos: GitHubRepo[]): string {
  const fields = repos.map(
    ({ owner, name }, i) =>
      `r${i}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { stargazerCount pushedAt isArchived owner { avatarUrl(size: ${AVATAR_FETCH_SIZE}) } }`,
  );
  return `query {\n  ${fields.join('\n  ')}\n}`;
}

const repoResultSchema = z.object({
  stargazerCount: z.number(),
  pushedAt: z.string().nullable(),
  isArchived: z.boolean(),
  owner: z.object({ avatarUrl: z.string() }),
});

export type RepoStats = Pick<StatsEntry, 'stars' | 'pushedAt' | 'archived' | 'avatarUrl'>;

/**
 * Reads a statsQuery response: stats per repo in query order, or an error
 * message for repos GitHub couldn't return (renamed away, deleted, private).
 */
export function parseStatsResponse(body: unknown, count: number): (RepoStats | { error: string })[] {
  const parsed = z
    .object({
      data: z.record(z.string(), z.unknown()).nullable().optional(),
      errors: z.array(z.object({ message: z.string(), path: z.array(z.union([z.string(), z.number()])).optional() })).optional(),
    })
    .parse(body);
  const errorFor = (alias: string) =>
    parsed.errors?.find((e) => e.path?.[0] === alias)?.message ?? parsed.errors?.[0]?.message ?? 'no data returned';

  return Array.from({ length: count }, (_, i) => {
    const alias = `r${i}`;
    const result = repoResultSchema.safeParse(parsed.data?.[alias]);
    if (!result.success) return { error: errorFor(alias) };
    const repo = result.data;
    return {
      stars: repo.stargazerCount,
      // An empty repo has never been pushed to; fall back to the epoch so it sorts last.
      pushedAt: repo.pushedAt ?? '1970-01-01T00:00:00Z',
      archived: repo.isArchived,
      avatarUrl: repo.owner.avatarUrl,
    };
  });
}
