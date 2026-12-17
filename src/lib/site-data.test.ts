import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entry } from '../schema.ts';
import { CATALOG, REAL_CATALOG } from '../test/fixtures.ts';
import type { LoadedEntry } from './data.ts';
import type { DetectedFile } from './detected.ts';
import { buildSiteData, CATEGORY_ORDER, entriesWith, INDEX_THRESHOLD, loadSiteData } from './site-data.ts';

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
  const data = await loadSiteData();
  assert.ok(data.entries.length > 50);
  for (const e of data.entries) for (const t of e.tools) assert.ok(data.tools.has(t), `${e.slug}: ${t} has a page`);
});
