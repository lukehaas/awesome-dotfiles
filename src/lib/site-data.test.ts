import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entry } from '../schema.ts';
import { CATALOG, REAL_CATALOG } from '../test/fixtures.ts';
import type { LoadedEntry } from './data.ts';
import type { DetectedFile } from './detected.ts';
import type { StatsFile } from './stats.ts';
import { buildSiteData, CATEGORY_ORDER, entriesWith, fetchRows, INDEX_THRESHOLD, loadSiteData, sortEntries } from './site-data.ts';

const entry = (slug: string, fields: Partial<Entry> = {}): LoadedEntry => ({
  slug,
  file: `data/dotfiles/${slug}.yml`,
  source: '',
  entry: { name: slug, repo: `https://github.com/${slug}/dotfiles`, description: `${slug}'s dotfiles`, ...fields },
});

const detected = (entries: Record<string, { os?: string[]; tools: string[] }>): DetectedFile => ({
  rules: '',
  entries: Object.fromEntries(
    Object.entries(entries).map(([slug, d]) => [slug, { repo: '', commit: '', os: d.os ?? [], tools: d.tools }]),
  ),
});

test('CATEGORY_ORDER lists every category in data/tools.yml exactly once', () => {
  assert.deepEqual([...CATEGORY_ORDER].sort(), Object.keys(REAL_CATALOG.categories).sort());
});

test('entries: resolved setup, card tool order, repo path, links, sorted by name', () => {
  const data = buildSiteData(
    CATALOG,
    [
      entry('zoe', { name: 'Zoe', tools: ['dwm'], ignore: ['fish'], x: 'zoe_x', bluesky: 'zoe.dev' }),
      entry('al', { name: 'al', repo: 'https://gitlab.com/al/dots/' }),
    ],
    detected({ zoe: { os: ['linux'], tools: ['stow', 'fish', 'zsh', 'neovim'] }, al: { tools: ['zsh'] } }),
  );
  assert.deepEqual(
    data.entries.map((e) => e.slug),
    ['al', 'zoe'],
  );
  const [al, zoe] = data.entries;
  assert.ok(al && zoe);
  // editor, shell, window management, dotfiles manager: CATEGORY_ORDER, not alphabetical.
  assert.deepEqual(zoe.tools, ['neovim', 'zsh', 'dwm', 'stow']);
  assert.deepEqual(zoe.os, ['linux']);
  assert.equal(zoe.repoPath, 'zoe/dotfiles');
  assert.deepEqual(
    zoe.links.map((l) => l.url),
    ['https://bsky.app/profile/zoe.dev', 'https://x.com/zoe_x'],
  );
  assert.equal(al.repoHost, 'gitlab.com');
  assert.equal(al.repoPath, 'al/dots');
});

test('tools: counts, related tools, OS split and the index threshold', () => {
  const setups = Array.from({ length: INDEX_THRESHOLD }, (_, i) => `e${i}`);
  const data = buildSiteData(
    CATALOG,
    setups.map((slug) => entry(slug)),
    detected(
      Object.fromEntries(
        setups.map((slug, i) => [slug, { os: i === 0 ? ['macos'] : ['linux'], tools: i === 0 ? ['zsh', 'neovim', 'fish'] : ['zsh', 'neovim'] }]),
      ),
    ),
  );
  const zsh = data.tools.get('zsh')!;
  assert.equal(zsh.count, INDEX_THRESHOLD);
  assert.equal(zsh.indexed, true);
  assert.deepEqual(zsh.related, [
    { slug: 'neovim', count: INDEX_THRESHOLD },
    { slug: 'fish', count: 1 },
  ]);
  assert.deepEqual(zsh.os, [
    { slug: 'linux', count: INDEX_THRESHOLD - 1 },
    { slug: 'macos', count: 1 },
  ]);
  assert.equal(data.tools.get('fish')!.indexed, false);
  assert.equal(data.tools.has('dwm'), false, 'unused tools get no page');
  assert.equal(data.os.get('linux')!.indexed, INDEX_THRESHOLD - 1 >= INDEX_THRESHOLD);
});

test('categories: in CATEGORY_ORDER, only those in use, tools by count', () => {
  const data = buildSiteData(
    CATALOG,
    [entry('a'), entry('b')],
    detected({ a: { tools: ['fish', 'zsh', 'neovim'] }, b: { tools: ['zsh'] } }),
  );
  assert.deepEqual(
    data.categories.map((c) => [c.slug, c.tools]),
    [
      ['editor', ['neovim']],
      ['shell', ['zsh', 'fish']],
    ],
  );
});

test('entriesWith filters by tool and OS', () => {
  const data = buildSiteData(
    CATALOG,
    [entry('a'), entry('b')],
    detected({ a: { os: ['macos'], tools: ['zsh'] }, b: { os: ['linux'], tools: ['zsh', 'fish'] } }),
  );
  assert.deepEqual(
    entriesWith(data, { tool: 'zsh' }).map((e) => e.slug),
    ['a', 'b'],
  );
  assert.deepEqual(
    entriesWith(data, { tool: 'zsh', os: 'linux' }).map((e) => e.slug),
    ['b'],
  );
});

test('loadSiteData builds from the real data without problems', async () => {
  const data = await loadSiteData(undefined, { verifyAvatars: false });
  assert.ok(data.entries.length > 50);
  for (const e of data.entries) for (const t of e.tools) assert.ok(data.tools.has(t), `${e.slug}: ${t} has a page`);
});

const statsFor = (entries: Record<string, { stars: number; pushedAt: string; addedAt: string; repo?: string }>): StatsFile => ({
  fetchedAt: '2026-12-17',
  entries: Object.fromEntries(
    Object.entries(entries).map(([slug, e]) => [
      slug,
      { repo: e.repo ?? `https://github.com/${slug}/dotfiles`, stars: e.stars, pushedAt: e.pushedAt, addedAt: e.addedAt, archived: false, avatarUrl: `https://avatars.githubusercontent.com/u/${slug}` },
    ]),
  ),
});

test('stats: merged into entries, default order by stars, stale repo URLs ignored', () => {
  const data = buildSiteData(
    CATALOG,
    [entry('a'), entry('b'), entry('c'), entry('moved', { repo: 'https://github.com/moved/new-dots' })],
    detected({}),
    statsFor({
      a: { stars: 5, pushedAt: '2026-01-01T00:00:00Z', addedAt: '2026-12-03' },
      b: { stars: 50, pushedAt: '2025-01-01T00:00:00Z', addedAt: '2026-12-01' },
      moved: { stars: 999, pushedAt: '2026-06-01T00:00:00Z', addedAt: '2026-12-02', repo: 'https://github.com/moved/old-dots' },
    }),
  );
  assert.equal(data.statsDate, '2026-12-17');
  // c has no stats and moved's stats are for its old URL: both after the starred ones, by name.
  assert.deepEqual(
    data.entries.map((e) => e.slug),
    ['b', 'a', 'c', 'moved'],
  );
  const moved = data.entries.find((e) => e.slug === 'moved');
  assert.equal(moved?.stars, undefined);
  assert.equal(data.entries[0]?.avatarUrl, 'https://avatars.githubusercontent.com/u/b');
});

test('sortEntries: updated, added, name; missing values last', () => {
  const data = buildSiteData(
    CATALOG,
    [entry('a'), entry('b'), entry('c')],
    detected({}),
    statsFor({
      a: { stars: 5, pushedAt: '2026-11-01T00:00:00Z', addedAt: '2026-12-01' },
      b: { stars: 50, pushedAt: '2025-01-01T00:00:00Z', addedAt: '2026-12-09' },
    }),
  );
  const order = (key: Parameters<typeof sortEntries>[1]) => sortEntries(data.entries, key).map((e) => e.slug);
  assert.deepEqual(order('updated'), ['a', 'b', 'c']);
  assert.deepEqual(order('added'), ['b', 'a', 'c']);
  assert.deepEqual(order('name'), ['a', 'b', 'c']);
  assert.deepEqual(order('stars'), ['b', 'a', 'c']);
});

test('tools: primary category is the first in CATEGORY_ORDER', () => {
  const data = buildSiteData(CATALOG, [entry('a')], detected({ a: { tools: ['zsh', 'neovim', 'stow'] } }));
  assert.equal(data.tools.get('neovim')?.primary, 'editor');
  assert.equal(data.tools.get('stow')?.primary, 'dotfiles-manager');
});

test('fetchRows: one row per primary category in card order; fold after the limit; highlight always shown', () => {
  const primary = (category: string) => ({ primary: category });
  const tools = new Map(
    [
      ['nvim', 'editor'],
      ['vim', 'editor'],
      ['zsh', 'shell'],
      ['kitty', 'terminal'],
      ['tmux', 'multiplexer'],
      ['niri', 'window-management'],
      ['waybar', 'status-bar'],
      ['git', 'git'],
      ['bat', 'cli'],
      ['eza', 'cli'],
    ].map(([slug, category]) => [slug!, primary(category!)]),
  );
  const entry = { tools: ['nvim', 'vim', 'zsh', 'kitty', 'tmux', 'niri', 'waybar', 'git', 'bat', 'eza'] };
  const { shown, more } = fetchRows(entry, tools);
  assert.deepEqual(
    shown.map((r) => r.category),
    ['editor', 'shell', 'terminal', 'multiplexer', 'window-management', 'status-bar'],
  );
  assert.deepEqual(shown[0]?.tools, ['nvim', 'vim']);
  assert.deepEqual(
    more.map((r) => [r.category, r.tools]),
    [
      ['git', ['git']],
      ['cli', ['bat', 'eza']],
    ],
  );
  // On the bat page, the CLI row shows.
  const onBat = fetchRows(entry, tools, 'bat');
  assert.ok(onBat.shown.some((r) => r.tools.includes('bat')));
  // That leaves only Git folded, a single tool, so it shows too.
  assert.deepEqual(onBat.more, []);
  assert.ok(onBat.shown.some((r) => r.tools.includes('git')));
});

test('fetchRows: a fold that would hide one tool shows it', () => {
  const tools = new Map(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((t, i) => [t, { primary: `cat${i}` }]));
  const { shown, more } = fetchRows({ tools: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }, tools);
  assert.equal(shown.length, 7);
  assert.equal(more.length, 0);
});
