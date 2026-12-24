/**
 * Everything the website shows, computed once at build time from data/.
 *
 * Pages never read entries, the catalog or detected.json themselves: they get
 * resolved setups, counts and page lists from here, so every page agrees.
 */
import { resolve } from 'node:path';
import type { Catalog, Entry } from '../schema.ts';
import { loadDataset, type LoadedEntry } from './data.ts';
import { loadDetected, resolveSetup, type DetectedFile } from './detected.ts';
import { mapLimit } from './links.ts';
import { compareBy, DEFAULT_SORT, type SortKey } from './sort.ts';
import { loadStats, type StatsFile } from './stats.ts';

/** Tool and OS pages with fewer setups are noindex and left out of the sitemap (website-ux.md section 3). */
export const INDEX_THRESHOLD = 3;
/** Category rows in a card's fetch readout before the rest fold under "More". */
export const FETCH_ROW_LIMIT = 6;
/** "Often used with" tools on a tool page. */
export const RELATED_TOOL_LIMIT = 8;

/**
 * Category order on cards and on /tools: the core of a setup first, so cards
 * line up and compare at a glance. Must list every category in data/tools.yml
 * (a test checks), so a new category needs a deliberate place.
 */
export const CATEGORY_ORDER = [
  'editor',
  'shell',
  'terminal',
  'multiplexer',
  'window-management',
  'compositor',
  'desktop-environment',
  'status-bar',
  'launcher',
  'prompt',
  'file-manager',
  'git',
  'cli',
  'ai',
  'dotfiles-manager',
  'package-manager',
  'keyboard',
  'automation',
  'notifications',
  'system-info',
  'system-monitor',
  'media',
  'browser',
  'news',
] as const;

export interface EntryLink {
  kind: 'website' | 'mastodon' | 'bluesky' | 'x';
  label: string;
  url: string;
}

export interface SiteEntry {
  slug: string;
  name: string;
  repo: string;
  /** "github.com", shown with the path when the host isn't GitHub. */
  repoHost: string;
  /** "folke/dot" */
  repoPath: string;
  description: string;
  tags: string[];
  /** Tool slugs in card order (category order, then most used, then name). */
  tools: string[];
  os: string[];
  links: EntryLink[];
  /** From data/stats.json; undefined for repos without stats (other hosts, or not fetched yet). */
  stars?: number;
  /** Last push, ISO date-time. */
  pushedAt?: string;
  /** Date added to the list, ISO date. */
  addedAt?: string;
  archived: boolean;
  /** GitHub avatar URL, downloaded at build (never shown directly). */
  avatarUrl?: string;
}

export { DEFAULT_SORT, SORTS, type SortKey } from './sort.ts';

export interface Count {
  slug: string;
  count: number;
}

export interface SiteTool {
  slug: string;
  name: string;
  categories: string[];
  /** The tool's first category in CATEGORY_ORDER: its row on cards and its colour. */
  primary: string;
  /** Setups that configure this tool. */
  count: number;
  indexed: boolean;
  /** Tools most often configured alongside this one. */
  related: Count[];
  /** OS split of the setups that configure this tool, most first. */
  os: Count[];
}

export interface SiteOs {
  slug: string;
  name: string;
  count: number;
  indexed: boolean;
}

export interface SiteCategory {
  slug: string;
  name: string;
  /** Tools in use, most setups first. */
  tools: string[];
}

export interface SiteData {
  /** All setups, in the default order. */
  entries: SiteEntry[];
  /** Tools used by at least one setup; each has a page. */
  tools: Map<string, SiteTool>;
  /** OSes used by at least one setup; each has a page. */
  os: Map<string, SiteOs>;
  /** Categories with at least one tool in use, in CATEGORY_ORDER. */
  categories: SiteCategory[];
  /** When the stats were fetched, ISO date ("updated 3 weeks ago" is relative to it). */
  statsDate?: string;
}

/** A copy of the list in the given order. */
export function sortEntries(entries: readonly SiteEntry[], key: SortKey): SiteEntry[] {
  return [...entries].sort(compareBy(key));
}

const byCountThenName = (names: (slug: string) => string) => (a: Count, b: Count) =>
  b.count - a.count || names(a.slug).localeCompare(names(b.slug), 'en', { sensitivity: 'base' });

function tally(counts: Map<string, number>, keys: Iterable<string>): void {
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
}

function toCounts(counts: Map<string, number>): Count[] {
  return [...counts].map(([slug, count]) => ({ slug, count }));
}

function entryLinks(entry: Entry): EntryLink[] {
  const links: EntryLink[] = [];
  if (entry.website) links.push({ kind: 'website', label: 'Website', url: entry.website });
  if (entry.mastodon) links.push({ kind: 'mastodon', label: 'Mastodon', url: entry.mastodon });
  if (entry.bluesky) links.push({ kind: 'bluesky', label: 'Bluesky', url: `https://bsky.app/profile/${entry.bluesky}` });
  if (entry.x) links.push({ kind: 'x', label: 'X', url: `https://x.com/${entry.x}` });
  return links;
}

/** Builds the site's view of the data. Pure: no I/O, so it's unit tested directly. */
export function buildSiteData(catalog: Catalog, loaded: LoadedEntry[], detected: DetectedFile, stats?: StatsFile): SiteData {
  const toolName = (slug: string) => catalog.tools[slug]?.name ?? slug;
  const categoryRank = new Map<string, number>(CATEGORY_ORDER.map((slug, i) => [slug, i]));
  const rankOf = (tool: string) =>
    Math.min(...(catalog.tools[tool]?.categories ?? []).map((c) => categoryRank.get(c) ?? CATEGORY_ORDER.length));

  const setups = loaded.map(({ slug, entry }) => ({ slug, entry, setup: resolveSetup(entry, detected.entries[slug]) }));

  const toolCounts = new Map<string, number>();
  const osCounts = new Map<string, number>();
  for (const { setup } of setups) {
    tally(toolCounts, setup.tools);
    tally(osCounts, setup.os);
  }

  const cardOrder = (a: string, b: string) =>
    rankOf(a) - rankOf(b) ||
    (toolCounts.get(b) ?? 0) - (toolCounts.get(a) ?? 0) ||
    toolName(a).localeCompare(toolName(b), 'en', { sensitivity: 'base' });

  const entries: SiteEntry[] = setups.map(({ slug, entry, setup }) => {
    const url = new URL(entry.repo);
    // Stats recorded for a different repo URL (the entry moved) are stale: ignore them.
    const s = stats?.entries[slug]?.repo === entry.repo ? stats.entries[slug] : undefined;
    return {
      slug,
      name: entry.name,
      repo: entry.repo,
      repoHost: url.host,
      repoPath: url.pathname.replace(/^\/|\/$/g, ''),
      description: entry.description,
      tags: entry.tags ?? [],
      tools: [...setup.tools].sort(cardOrder),
      os: setup.os,
      links: entryLinks(entry),
      stars: s?.stars,
      pushedAt: s?.pushedAt,
      addedAt: s?.addedAt,
      archived: s?.archived ?? false,
      avatarUrl: s?.avatarUrl,
    };
  });

  const tools = new Map<string, SiteTool>();
  for (const [slug, count] of toolCounts) {
    const withTool = setups.filter(({ setup }) => setup.tools.includes(slug));
    const related = new Map<string, number>();
    const os = new Map<string, number>();
    for (const { setup } of withTool) {
      tally(related, setup.tools.filter((t) => t !== slug));
      tally(os, setup.os);
    }
    const tool = catalog.tools[slug];
    const categories = tool?.categories ?? [];
    tools.set(slug, {
      slug,
      name: toolName(slug),
      categories,
      primary: [...categories].sort((a, b) => (categoryRank.get(a) ?? 99) - (categoryRank.get(b) ?? 99))[0] ?? 'cli',
      count,
      indexed: count >= INDEX_THRESHOLD,
      related: toCounts(related).sort(byCountThenName(toolName)).slice(0, RELATED_TOOL_LIMIT),
      os: toCounts(os).sort(byCountThenName((s) => catalog.os[s] ?? s)),
    });
  }

  const os = new Map<string, SiteOs>(
    toCounts(osCounts)
      .sort(byCountThenName((s) => catalog.os[s] ?? s))
      .map(({ slug, count }) => [slug, { slug, name: catalog.os[slug] ?? slug, count, indexed: count >= INDEX_THRESHOLD }]),
  );

  const categories: SiteCategory[] = CATEGORY_ORDER.filter((slug) => slug in catalog.categories)
    .map((slug) => ({
      slug,
      name: catalog.categories[slug] ?? slug,
      tools: toCounts(toolCounts)
        .filter(({ slug: tool }) => catalog.tools[tool]?.categories.includes(slug))
        .sort(byCountThenName(toolName))
        .map(({ slug: tool }) => tool),
    }))
    .filter((category) => category.tools.length > 0);

  return { entries: sortEntries(entries, DEFAULT_SORT), tools, os, categories, statsDate: stats?.fetchedAt };
}

/**
 * Drops avatars GitHub doesn't serve as an image right now (a deleted
 * account, an outage), so their cards show a placeholder. Astro downloads
 * avatars after the pages render, where a failure would fail the whole build.
 */
async function verifyAvatars(entries: SiteEntry[]): Promise<void> {
  await mapLimit(
    entries.filter((e) => e.avatarUrl),
    8,
    async (entry) => {
      const check = async () => {
        const response = await fetch(entry.avatarUrl!, {
          method: 'HEAD',
          redirect: 'manual',
          signal: AbortSignal.timeout(10_000),
        });
        const type = response.headers.get('content-type') ?? '';
        if (response.status !== 200 || !type.startsWith('image/')) throw new Error(`${response.status} ${type}`);
      };
      try {
        // One retry after a short pause, so a network blip doesn't cost an avatar.
        await check().catch(async () => {
          await new Promise((done) => setTimeout(done, 1000));
          await check();
        });
      } catch (error) {
        console.warn(`Avatar for ${entry.slug} unavailable, showing a placeholder: ${error instanceof Error ? error.message : error}`);
        entry.avatarUrl = undefined;
      }
    },
  );
}

let cached: Promise<SiteData> | undefined;

/**
 * Loads data/ once per build. Throws on invalid data, so a broken entry fails
 * the build. `verifyAvatars: false` skips the network check (unit tests).
 */
export function loadSiteData(dataDir = resolve('data'), options: { verifyAvatars?: boolean } = {}): Promise<SiteData> {
  if (options.verifyAvatars === false) return loadOnce(dataDir, false);
  cached ??= loadOnce(dataDir, true);
  return cached;
}

async function loadOnce(dataDir: string, checkAvatars: boolean): Promise<SiteData> {
  const [{ catalog, entries, problems }, detected, stats] = await Promise.all([
    loadDataset(dataDir),
    loadDetected(dataDir),
    loadStats(dataDir),
  ]);
  if (!catalog || problems.length > 0) {
    const lines = problems.map((p) => `  ${p.file}: ${p.message}`).join('\n');
    throw new Error(`Invalid data, run \`npm run validate\` for details:\n${lines}`);
  }
  const data = buildSiteData(catalog, entries, detected, stats);
  if (checkAvatars) await verifyAvatars(data.entries);
  return data;
}

export interface FetchRow {
  category: string;
  tools: string[];
}

/**
 * A card's tools as fetch-readout rows, one per primary category, in card
 * order. The first FETCH_ROW_LIMIT rows show; the rest fold under "More". The
 * row holding `highlight` (a tool page's tool) always shows. A fold that would
 * hide a single tool shows it instead.
 */
export function fetchRows(
  entry: Pick<SiteEntry, 'tools'>,
  tools: ReadonlyMap<string, Pick<SiteTool, 'primary'>>,
  highlight?: string,
): { shown: FetchRow[]; more: FetchRow[] } {
  const rows: FetchRow[] = [];
  for (const tool of entry.tools) {
    const category = tools.get(tool)?.primary ?? 'cli';
    const row = rows.find((r) => r.category === category);
    if (row) row.tools.push(tool);
    else rows.push({ category, tools: [tool] });
  }
  const shown = rows.filter((row, i) => i < FETCH_ROW_LIMIT || (highlight !== undefined && row.tools.includes(highlight)));
  const more = rows.filter((row) => !shown.includes(row));
  if (more.reduce((n, row) => n + row.tools.length, 0) <= 1) return { shown: rows, more: [] };
  return { shown, more };
}

/** The tools most often configured in setups for an OS, or alongside a tool, most first. */
export function topTools(data: SiteData, filter: { tool?: string; os?: string }, limit: number): Count[] {
  const counts = new Map<string, number>();
  for (const entry of entriesWith(data, filter)) tally(counts, entry.tools.filter((t) => t !== filter.tool));
  return toCounts(counts)
    .sort((a, b) => b.count - a.count || a.slug.localeCompare(b.slug))
    .slice(0, limit);
}

/** Setups that configure a tool, or run on an OS, in the default order. */
export function entriesWith(data: SiteData, filter: { tool?: string; os?: string }): SiteEntry[] {
  return data.entries.filter(
    (e) => (!filter.tool || e.tools.includes(filter.tool)) && (!filter.os || e.os.includes(filter.os)),
  );
}
