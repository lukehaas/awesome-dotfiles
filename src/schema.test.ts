import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalogSchema, createEntrySchema } from './schema.ts';
import { CATALOG, REAL_CATALOG } from './test/fixtures.ts';

const schema = createEntrySchema(CATALOG);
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
      website: 'https://jane.dev',
      mastodon: 'https://social.example.co.uk/@jane',
      bluesky: 'jane.bsky.social',
      x: 'jane_doe',
      os: ['linux', 'macos'],
      tools: ['dwm'],
      ignore: ['stow'],
      tags: ['minimal', 'tiling'],
    }),
    [],
  );
});

test('requires name, repo and description', () => {
  assert.equal(messages({}).length, 3);
});

test('rejects unknown keys, including removed fields', () => {
  for (const key of ['twitter', 'country', 'emoji', 'editor', 'shell', 'wm', 'manager']) {
    assert.match(messages({ ...base, [key]: 'x' }).join(), new RegExp(key), key);
  }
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

test('tools, ignore and os must exist in the catalog, with a helpful message', () => {
  assert.match(messages({ ...base, tools: ['nvim'] }).join(), /unknown tool "nvim".*data\/tools\.yml/);
  assert.match(messages({ ...base, ignore: ['nvim'] }).join(), /unknown tool "nvim"/);
  assert.match(messages({ ...base, os: ['beos'] }).join(), /unknown os "beos"/);
});

test('a tool cannot be both added and ignored', () => {
  assert.match(messages({ ...base, tools: ['dwm'], ignore: ['dwm'] }).join(), /both "tools" and "ignore"/);
});

test('rejects empty and duplicate lists', () => {
  assert.notDeepEqual(messages({ ...base, tools: [] }), []);
  assert.notDeepEqual(messages({ ...base, os: ['linux', 'linux'] }), []);
});

test('tags: limited, slugs, and never a tool', () => {
  assert.deepEqual(messages({ ...base, tags: ['a', 'b', 'c', 'd', 'e'] }), []);
  assert.notDeepEqual(messages({ ...base, tags: ['a', 'b', 'c', 'd', 'e', 'f'] }), []);
  assert.notDeepEqual(messages({ ...base, tags: ['Not A Slug'] }), []);
  assert.match(messages({ ...base, tags: ['neovim'] }).join(), /"neovim" is a tool, not a tag/);
});

test('validates social fields loosely', () => {
  assert.deepEqual(messages({ ...base, bluesky: 'jane.dev' }), []);
  assert.notDeepEqual(messages({ ...base, bluesky: '@jane.bsky.social' }), []);
  assert.notDeepEqual(messages({ ...base, x: '@jane' }), []);
  assert.notDeepEqual(messages({ ...base, mastodon: 'https://hachyderm.io/jane' }), []);
  assert.notDeepEqual(messages({ ...base, mastodon: 'not a url' }), []);
  assert.notDeepEqual(messages({ ...base, website: 42 }), []);
});

test('the real catalog (data/tools.yml) is valid', () => {
  assert.ok(Object.keys(REAL_CATALOG.tools).length > 50);
});

test('catalog: categories and os must exist, regexes must compile, code-detected tools must stay', () => {
  const tool = (extra: object) => ({ ...CATALOG, tools: { ...CATALOG.tools, x: { name: 'X', categories: ['editor'], ...extra } } });
  const issues = (catalog: unknown) => {
    const result = catalogSchema.safeParse(catalog);
    return result.success ? '' : result.error.issues.map((i) => i.message).join(' | ');
  };
  assert.equal(issues(tool({})), '');
  assert.match(issues(tool({ categories: ['nope'] })), /unknown category "nope"/);
  assert.match(issues(tool({ os: ['beos'] })), /unknown os "beos"/);
  assert.match(issues(tool({ paths: ['(unclosed'] })), /valid regular expression/);
  assert.match(issues(tool({ detect: ['Has/Slash'] })), /lowercase name/);
  assert.match(issues(tool({ name: 'Neovim' })), /same name as "neovim"/);
  const { stow: _stow, ...withoutStow } = CATALOG.tools;
  assert.match(issues({ ...CATALOG, tools: withoutStow }), /"stow" is detected by code/);
});
