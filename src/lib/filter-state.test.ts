import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyFilters,
  EMPTY_STATE,
  isEmpty,
  matches,
  normalize,
  parseState,
  serializeState,
  suggestTools,
  type FilterItem,
} from './filter-state.ts';

const item = (tools: string[], os: string[], text = ''): FilterItem => ({
  tools: new Set(tools),
  os: new Set(os),
  text: normalize(text),
});

const nvimMac = item(['neovim', 'tmux'], ['macos'], 'Zoë Doe minimal Neovim setup');
const nvimLinux = item(['neovim', 'zsh'], ['linux'], 'Al hyprland rice');
const emacsBoth = item(['emacs'], ['linux', 'macos'], 'Emacs everywhere');
const items = [nvimMac, nvimLinux, emacsBoth];

test('normalize: lowercase, no accents, collapsed whitespace', () => {
  assert.equal(normalize('  Zoë   DOE\n'), 'zoe doe');
});

test('search: every word, any order, case and accents ignored', () => {
  assert.ok(matches(nvimMac, { ...EMPTY_STATE, q: 'neovim zoe' }));
  assert.ok(matches(nvimMac, { ...EMPTY_STATE, q: 'MINIMAL  zoë' }));
  assert.ok(!matches(nvimMac, { ...EMPTY_STATE, q: 'neovim hyprland' }));
});

test('tools: all of; os: any of', () => {
  assert.ok(matches(nvimMac, { ...EMPTY_STATE, tools: ['neovim', 'tmux'] }));
  assert.ok(!matches(nvimMac, { ...EMPTY_STATE, tools: ['neovim', 'zsh'] }));
  assert.ok(matches(emacsBoth, { ...EMPTY_STATE, os: ['macos'] }));
  assert.ok(matches(nvimLinux, { ...EMPTY_STATE, os: ['macos', 'linux'] }));
  assert.ok(!matches(nvimLinux, { ...EMPTY_STATE, os: ['macos'] }));
});

test('applyFilters: visibility, shown count, tool and OS counts', () => {
  const result = applyFilters(items, { ...EMPTY_STATE, tools: ['neovim'], os: ['macos'] });
  assert.deepEqual(result.visible, [true, false, false]);
  assert.equal(result.shown, 1);
  // Tool counts are over what's shown: adding tmux keeps 1, zsh would leave 0.
  assert.equal(result.toolCounts.get('tmux'), 1);
  assert.equal(result.toolCounts.get('zsh'), undefined);
  // OS counts ignore the OS selection: with Neovim selected, Linux would add one.
  assert.equal(result.osCounts.get('linux'), 1);
  assert.equal(result.osCounts.get('macos'), 1);
});

test('applyFilters with no filters shows everything', () => {
  const result = applyFilters(items, EMPTY_STATE);
  assert.equal(result.shown, 3);
  assert.equal(result.toolCounts.get('neovim'), 2);
  assert.equal(result.osCounts.get('linux'), 2);
});

test('parseState keeps only values offered on the page, without duplicates', () => {
  const allowed = { tools: new Set(['neovim', 'tmux']), os: new Set(['macos']) };
  assert.deepEqual(parseState('?q=+minimal+&tool=neovim&tool=nope&tool=neovim&os=macos&os=beos&sort=updated', allowed), {
    q: 'minimal',
    tools: ['neovim'],
    os: ['macos'],
    sort: 'updated',
  });
  assert.equal(parseState('?sort=bogus', allowed).sort, 'stars', 'unknown sort falls back to the default');
  assert.deepEqual(parseState('', allowed), EMPTY_STATE);
});

test('serializeState round-trips and keeps other parameters', () => {
  const state = { q: 'minimal setup', tools: ['neovim', 'tmux'], os: ['macos'], sort: 'name' as const };
  const query = serializeState(state, '?ref=hn&tool=old&sort=updated');
  assert.equal(query, '?ref=hn&q=minimal+setup&tool=neovim&tool=tmux&os=macos&sort=name');
  const allowed = { tools: new Set(['neovim', 'tmux']), os: new Set(['macos']) };
  assert.deepEqual(parseState(query, allowed), state);
  assert.equal(serializeState(EMPTY_STATE), '');
  assert.equal(serializeState({ ...EMPTY_STATE, sort: 'stars' }), '', 'the default sort stays out of the URL');
});

test('isEmpty', () => {
  assert.ok(isEmpty(EMPTY_STATE));
  assert.ok(isEmpty({ ...EMPTY_STATE, q: '  ' }));
  assert.ok(!isEmpty({ ...EMPTY_STATE, os: ['linux'] }));
  assert.ok(isEmpty({ ...EMPTY_STATE, sort: 'updated' }), 'sorting is not filtering');
});

test('suggestTools: ranked exact, prefix, word start, anywhere; then by count', () => {
  const options = [
    { slug: 'neovim', name: 'Neovim' },
    { slug: 'vim', name: 'Vim' },
    { slug: 'lazyvim', name: 'LazyVim' },
    { slug: 'vscode', name: 'VS Code' },
    { slug: 'claude-code', name: 'Claude Code' },
    { slug: 'hyprland', name: 'Hyprland' },
    { slug: 'hyprpaper', name: 'hyprpaper' },
  ];
  const counts = new Map([
    ['neovim', 36],
    ['vim', 22],
    ['lazyvim', 4],
    ['vscode', 8],
    ['claude-code', 15],
    ['hyprland', 14],
    ['hyprpaper', 0],
  ]);
  const names = (q: string, selected: string[] = []) => suggestTools(q, options, counts, selected).map((o) => o.slug);
  assert.deepEqual(names('vim'), ['vim', 'neovim', 'lazyvim']);
  assert.deepEqual(names('code'), ['claude-code', 'vscode']);
  assert.deepEqual(names('HYPR'), ['hyprland'], 'case ignored; tools with no setups left out');
  assert.deepEqual(names('vim', ['vim']), ['neovim', 'lazyvim'], 'selected tools left out');
  assert.deepEqual(names('v'), [], 'needs two characters');
  assert.deepEqual(names('zzz'), []);
});
