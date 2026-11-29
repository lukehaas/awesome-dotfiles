import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeDataDir, VALID_ENTRY } from '../test/fixtures.ts';
import type { LinkResult } from './links.ts';
import { formatReport, validate } from './validate.ts';

const OTHER_ENTRY = VALID_ENTRY.replace('janedoe/dotfiles', 'bob/dotfiles').replace('Jane Doe', 'Bob');

async function withDirs<T>(base: Record<string, string>, candidate: Record<string, string>, fn: (dirs: { base: string; candidate: string }) => Promise<T>) {
  const b = await makeDataDir(base);
  const c = await makeDataDir(candidate);
  try {
    return await fn({ base: b.dir, candidate: c.dir });
  } finally {
    await b.cleanup();
    await c.cleanup();
  }
}

const recordLinks = (results: Record<string, LinkResult['state']> = {}) => {
  const checked: string[] = [];
  const checkLink = async (url: string): Promise<LinkResult> => {
    checked.push(url);
    const state = results[url] ?? 'ok';
    return state === 'ok' ? { url, state } : { url, state, reason: 'test' };
  };
  return { checked, checkLink };
};

test('only checks links of new or changed entries', async () => {
  await withDirs(
    { 'dotfiles/jane.yml': VALID_ENTRY },
    { 'dotfiles/jane.yml': VALID_ENTRY, 'dotfiles/bob.yml': OTHER_ENTRY },
    async ({ base, candidate }) => {
      const { checked, checkLink } = recordLinks();
      const report = await validate({ dataDir: candidate, baseDataDir: base, checkLink });
      assert.deepEqual(report.errors, []);
      assert.deepEqual(report.changedEntries, ['data/dotfiles/bob.yml']);
      assert.deepEqual(checked, ['https://github.com/bob/dotfiles']);
      assert.equal(report.totalEntries, 2);
    },
  );
});

test('dead links are errors, unconfirmed links are warnings', async () => {
  await withDirs({}, { 'dotfiles/jane.yml': VALID_ENTRY, 'dotfiles/bob.yml': OTHER_ENTRY }, async ({ base, candidate }) => {
    const { checkLink } = recordLinks({
      'https://github.com/janedoe/dotfiles': 'dead',
      'https://github.com/bob/dotfiles': 'unknown',
    });
    const report = await validate({ dataDir: candidate, baseDataDir: base, checkLink });
    assert.deepEqual(report.errors.map((e) => e.file), ['data/dotfiles/jane.yml']);
    assert.deepEqual(report.warnings.map((w) => w.file), ['data/dotfiles/bob.yml']);
  });
});

test('contributors may only change entries and the vocab', async () => {
  await withDirs({}, { 'dotfiles/jane.yml': VALID_ENTRY }, async ({ candidate }) => {
    const changedFiles = ['data/dotfiles/jane.yml', 'data/vocab.yml', 'data/dotfiles/removed.yml', 'scripts/validate.ts', 'data/LICENSE'];
    const report = await validate({ dataDir: candidate, changedFiles, network: false });
    assert.deepEqual(report.errors.map((e) => e.file), ['scripts/validate.ts', 'data/LICENSE']);

    const maintainer = await validate({ dataDir: candidate, changedFiles, allowAnyPath: true, network: false });
    assert.deepEqual(maintainer.errors, []);
  });
});

test('offline mode checks no links', async () => {
  await withDirs({}, { 'dotfiles/jane.yml': VALID_ENTRY }, async ({ candidate }) => {
    const { checked, checkLink } = recordLinks();
    const report = await validate({ dataDir: candidate, network: false, checkLink });
    assert.deepEqual(checked, []);
    assert.equal(report.linksChecked, 0);
  });
});

test('report puts contributor-controlled text inside a code block', () => {
  const markdown = formatReport({
    errors: [{ file: 'data/dotfiles/x.yml', message: 'editor: unknown "@someone ``` [link](https://evil)"' }],
    warnings: [],
    totalEntries: 1,
    changedEntries: ['data/dotfiles/x.yml'],
    linksChecked: 0,
  });
  assert.match(markdown, /❌ Validation failed/);
  const fence = markdown.match(/^(`{4,})text$/m)?.[1];
  assert.ok(fence, 'uses a fence longer than any backtick run in the content');
  const [, inside] = markdown.split(`${fence}text\n`);
  assert.ok(inside?.includes('@someone'));
});

test('passing report', () => {
  const markdown = formatReport({ errors: [], warnings: [], totalEntries: 3, changedEntries: ['a'], linksChecked: 1 });
  assert.match(markdown, /✅ Validation passed/);
  assert.match(markdown, /Checked 1 changed entry \(3 in total\), 1 link\./);
});
