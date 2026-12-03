import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LoadedEntry } from './data.ts';
import { countryFlag, escapeMarkdown, renderEntryLine, renderReadme, sortEntries } from './readme.ts';

const loaded = (slug: string, entry: Partial<LoadedEntry['entry']>): LoadedEntry => ({
  slug,
  file: `data/dotfiles/${slug}.yml`,
  source: '',
  entry: { name: slug, repo: `https://github.com/${slug}/dotfiles`, description: 'Setup', ...entry },
});

test('renders flag, link, description and setup in field order', () => {
  const line = renderEntryLine(loaded('jane', { name: 'Jane', country: 'NL', shell: ['fish'], os: ['linux'], manager: ['stow'] }));
  assert.equal(line, '- 🇳🇱 [Jane](https://github.com/jane/dotfiles) - Setup');
});

test('escapes markdown and HTML in contributor text', () => {
  const line = renderEntryLine(loaded('x', { name: '[evil](https://bad.example)', description: '<img src=x> *bold*' }));
  assert.ok(!line.includes('[evil]('));
  assert.ok(line.includes('\\<img'));
  assert.ok(line.includes('\\*bold\\*'));
  assert.equal(escapeMarkdown('a_b'), 'a\\_b');
});

test('sorts by name case-insensitively, then slug', () => {
  const sorted = sortEntries([loaded('c', { name: 'bob' }), loaded('b', { name: 'Alice' }), loaded('a', { name: 'alice' })]);
  assert.deepEqual(sorted.map((e) => e.slug), ['a', 'b', 'c']);
});

test('country flags', () => {
  assert.equal(countryFlag('GB'), '🇬🇧');
  assert.equal(countryFlag('us'), '🇺🇸');
});

test('fills the template, requiring only {{entries}}', () => {
  const out = renderReadme('Count: {{count}}\n{{entries}}\n', [loaded('jane', { name: 'Jane' })]);
  assert.equal(out, 'Count: 1\n- [Jane](https://github.com/jane/dotfiles) - Setup\n');
  assert.equal(renderReadme('List:\n{{entries}}\n', [loaded('jane', { name: 'Jane' })]), 'List:\n- [Jane](https://github.com/jane/dotfiles) - Setup\n');
  assert.throws(() => renderReadme('{{count}}', []), /\{\{entries\}\}/);
});

test('entry text containing "$&" is inserted literally', () => {
  const out = renderReadme('{{count}} {{entries}}', [loaded('d', { name: 'Dollar', description: 'costs $& more' })]);
  assert.ok(out.includes('costs $\\& more'));
});
