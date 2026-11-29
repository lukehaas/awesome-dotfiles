import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEntrySchema, vocabSchema } from './schema.ts';
import { VOCAB } from './test/fixtures.ts';

const schema = createEntrySchema(VOCAB);
const base = { name: 'Jane Doe', repo: 'https://github.com/janedoe/dotfiles', description: 'My setup' };

const messages = (input: unknown) => {
  const result = schema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
};

test('accepts a minimal entry', () => {
  assert.deepEqual(messages(base), []);
});

test('accepts a full entry', () => {
  assert.deepEqual(
    messages({
      ...base,
      country: 'NL',
      emoji: '🐧',
      website: 'https://jane.dev',
      mastodon: 'https://social.example.co.uk/@jane',
      bluesky: 'jane.bsky.social',
      x: 'jane_doe',
      os: ['linux', 'macos'],
      shell: ['fish'],
      editor: ['neovim'],
      terminal: ['ghostty'],
      wm: ['hyprland'],
      manager: ['stow'],
      tags: ['minimal', 'tiling'],
    }),
    [],
  );
});

test('requires name, repo and description', () => {
  const result = messages({});
  assert.equal(result.length, 3);
});

test('rejects unknown keys', () => {
  assert.match(messages({ ...base, twitter: 'jane' }).join(), /twitter/);
});

test('requires https URLs', () => {
  assert.notDeepEqual(messages({ ...base, repo: 'http://github.com/jane/dotfiles' }), []);
  assert.notDeepEqual(messages({ ...base, repo: 'github.com/jane/dotfiles' }), []);
  assert.notDeepEqual(messages({ ...base, repo: 'javascript:alert(1)' }), []);
});

test('rejects multi-line or overlong text', () => {
  assert.notDeepEqual(messages({ ...base, description: 'line one\nline two' }), []);
  assert.notDeepEqual(messages({ ...base, description: 'x'.repeat(121) }), []);
  assert.notDeepEqual(messages({ ...base, name: ' Jane' }), []);
});

test('validates setup values against the vocab, with a helpful message', () => {
  const [message] = messages({ ...base, editor: ['nvim'] });
  assert.match(message ?? '', /unknown editor "nvim".*data\/vocab\.yml/);
});

test('rejects empty and duplicate lists', () => {
  assert.notDeepEqual(messages({ ...base, os: [] }), []);
  assert.notDeepEqual(messages({ ...base, os: ['linux', 'linux'] }), []);
});

test('limits tags', () => {
  assert.deepEqual(messages({ ...base, tags: ['a', 'b', 'c', 'd', 'e'] }), []);
  assert.notDeepEqual(messages({ ...base, tags: ['a', 'b', 'c', 'd', 'e', 'f'] }), []);
  assert.notDeepEqual(messages({ ...base, tags: ['Not A Slug'] }), []);
});

test('validates country codes', () => {
  assert.deepEqual(messages({ ...base, country: 'GB' }), []);
  assert.notDeepEqual(messages({ ...base, country: 'gb' }), []);
  assert.notDeepEqual(messages({ ...base, country: 'XX' }), []);
  assert.notDeepEqual(messages({ ...base, country: '🇬🇧' }), []);
});

test('validates social fields loosely', () => {
  assert.deepEqual(messages({ ...base, bluesky: 'jane.dev' }), []);
  assert.notDeepEqual(messages({ ...base, bluesky: '@jane.bsky.social' }), []);
  assert.notDeepEqual(messages({ ...base, x: '@jane' }), []);
  assert.notDeepEqual(messages({ ...base, mastodon: 'https://hachyderm.io/jane' }), []);
  assert.notDeepEqual(messages({ ...base, mastodon: 'not a url' }), []);
  assert.notDeepEqual(messages({ ...base, website: 42 }), []);
  assert.notDeepEqual(messages({ ...base, emoji: 'not emoji' }), []);
  assert.notDeepEqual(messages({ ...base, emoji: '🐧🐧' }), []);
});

test('vocab requires every category, slug keys and at least one value', () => {
  assert.equal(vocabSchema.safeParse(VOCAB).success, true);
  assert.equal(vocabSchema.safeParse({ ...VOCAB, os: {} }).success, false);
  assert.equal(vocabSchema.safeParse({ ...VOCAB, os: { 'Mac OS': 'macOS' } }).success, false);
  const { wm: _wm, ...missing } = VOCAB;
  assert.equal(vocabSchema.safeParse(missing).success, false);
  assert.equal(vocabSchema.safeParse({ ...VOCAB, extra: { a: 'A' } }).success, false);
});
