import assert from 'node:assert/strict';
import { symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { makeDataDir, VALID_ENTRY } from '../test/fixtures.ts';
import { loadDataset } from './data.ts';

async function load(files: Record<string, string>) {
  const { dir, cleanup } = await makeDataDir(files);
  try {
    return await loadDataset(dir);
  } finally {
    await cleanup();
  }
}

const problemsFor = (dataset: Awaited<ReturnType<typeof load>>, file: string) =>
  dataset.problems.filter((p) => p.file === file).map((p) => p.message);

test('loads valid entries with slug and repo-relative file', async () => {
  const dataset = await load({ 'dotfiles/jane-doe.yml': VALID_ENTRY });
  assert.deepEqual(dataset.problems, []);
  assert.equal(dataset.entries.length, 1);
  assert.equal(dataset.entries[0]?.slug, 'jane-doe');
  assert.equal(dataset.entries[0]?.file, 'data/dotfiles/jane-doe.yml');
  assert.equal(dataset.entries[0]?.entry.name, 'Jane Doe');
});

test('reports missing required fields as "is required"', async () => {
  const dataset = await load({ 'dotfiles/jane.yml': 'name: Jane\n' });
  assert.deepEqual(problemsFor(dataset, 'data/dotfiles/jane.yml').sort(), ['description: is required', 'repo: is required']);
});

test('rejects bad filenames and extensions', async () => {
  const dataset = await load({ 'dotfiles/Jane_Doe.yml': VALID_ENTRY, 'dotfiles/jane.yaml': VALID_ENTRY });
  assert.equal(dataset.entries.length, 0);
  assert.match(problemsFor(dataset, 'data/dotfiles/Jane_Doe.yml').join(), /filename/);
  assert.match(problemsFor(dataset, 'data/dotfiles/jane.yaml').join(), /\.yml/);
});

test('reports invalid YAML and duplicate keys', async () => {
  const dataset = await load({
    'dotfiles/broken.yml': 'name: [unclosed\n',
    'dotfiles/dupe-key.yml': `${VALID_ENTRY}name: Again\n`,
  });
  assert.match(problemsFor(dataset, 'data/dotfiles/broken.yml').join(), /invalid YAML/);
  assert.match(problemsFor(dataset, 'data/dotfiles/dupe-key.yml').join(), /invalid YAML/);
});

test('rejects YAML aliases', async () => {
  const dataset = await load({
    'dotfiles/alias.yml': 'name: &n Jane\nrepo: https://github.com/jane/dotfiles\ndescription: *n\n',
  });
  assert.match(problemsFor(dataset, 'data/dotfiles/alias.yml').join(), /aliases/);
});

test('treats YAML 1.1 booleans like "no" as strings', async () => {
  const dataset = await load({ 'dotfiles/nora.yml': `${VALID_ENTRY}tags: [no, yes, on]\n` });
  assert.deepEqual(dataset.problems, []);
  assert.deepEqual(dataset.entries[0]?.entry.tags, ['no', 'yes', 'on']);
});

test('flags every entry that shares a repo', async () => {
  const dataset = await load({
    'dotfiles/a.yml': VALID_ENTRY,
    'dotfiles/b.yml': VALID_ENTRY.replace('janedoe/dotfiles', 'JaneDoe/Dotfiles.git'),
    'dotfiles/c.yml': VALID_ENTRY.replace('janedoe/dotfiles', 'janedoe/other'),
  });
  assert.match(problemsFor(dataset, 'data/dotfiles/a.yml').join(), /already listed in data\/dotfiles\/b\.yml/);
  assert.match(problemsFor(dataset, 'data/dotfiles/b.yml').join(), /already listed in data\/dotfiles\/a\.yml/);
  assert.deepEqual(problemsFor(dataset, 'data/dotfiles/c.yml'), []);
});

test('refuses symlinked entries', async () => {
  const { dir, cleanup } = await makeDataDir({});
  try {
    await symlink('/etc/hosts', join(dir, 'dotfiles', 'sneaky.yml'));
    const dataset = await loadDataset(dir);
    assert.match(problemsFor(dataset, 'data/dotfiles/sneaky.yml').join(), /symlink/);
  } finally {
    await cleanup();
  }
});

test('stops at an invalid catalog', async () => {
  const dataset = await load({ 'tools.yml': 'os: {}\n', 'dotfiles/jane.yml': VALID_ENTRY });
  assert.equal(dataset.catalog, null);
  assert.ok(dataset.problems.some((p) => p.file === 'data/tools.yml'));
});
