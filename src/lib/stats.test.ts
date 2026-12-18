import assert from 'node:assert/strict';
import { test } from 'node:test';
import { githubRepo, parseStatsResponse, serializeStats, statsFileSchema, statsQuery, type StatsFile } from './stats.ts';

test('githubRepo: owner and name from github.com URLs only', () => {
  assert.deepEqual(githubRepo('https://github.com/folke/dot'), { owner: 'folke', name: 'dot' });
  assert.deepEqual(githubRepo('https://www.GitHub.com/a-b/c.d_e/'), { owner: 'a-b', name: 'c.d_e' });
  assert.deepEqual(githubRepo('https://github.com/x/dots.git'), { owner: 'x', name: 'dots' });
  assert.equal(githubRepo('https://gitlab.com/x/dots'), undefined);
  assert.equal(githubRepo('https://github.com/onlyowner'), undefined);
});

test('statsQuery: one alias per repo, names quoted', () => {
  const query = statsQuery([
    { owner: 'folke', name: 'dot' },
    { owner: 'a', name: 'b.c' },
  ]);
  assert.match(query, /r0: repository\(owner: "folke", name: "dot"\)/);
  assert.match(query, /r1: repository\(owner: "a", name: "b\.c"\)/);
  assert.match(query, /avatarUrl\(size: 96\)/);
});

test('parseStatsResponse: stats in order, errors for missing repos', () => {
  const body = {
    data: {
      r0: { stargazerCount: 1200, pushedAt: '2026-11-02T10:00:00Z', isArchived: false, owner: { avatarUrl: 'https://avatars.githubusercontent.com/u/1?s=96&v=4' } },
      r1: null,
      r2: { stargazerCount: 3, pushedAt: null, isArchived: true, owner: { avatarUrl: 'https://avatars.githubusercontent.com/u/2?s=96&v=4' } },
    },
    errors: [{ type: 'NOT_FOUND', path: ['r1'], message: "Could not resolve to a Repository with the name 'x/gone'." }],
  };
  const [a, b, c] = parseStatsResponse(body, 3);
  assert.deepEqual(a, {
    stars: 1200,
    pushedAt: '2026-11-02T10:00:00Z',
    archived: false,
    avatarUrl: 'https://avatars.githubusercontent.com/u/1?s=96&v=4',
  });
  assert.deepEqual(b, { error: "Could not resolve to a Repository with the name 'x/gone'." });
  assert.ok(c && 'stars' in c && c.archived && c.pushedAt.startsWith('1970'));
});

test('parseStatsResponse: a failed request gives an error for every repo', () => {
  const results = parseStatsResponse({ errors: [{ message: 'Bad credentials' }] }, 2);
  assert.deepEqual(results, [{ error: 'Bad credentials' }, { error: 'Bad credentials' }]);
});

test('serializeStats: sorted, validates, round-trips', () => {
  const entry = {
    repo: 'https://github.com/x/y',
    stars: 1,
    pushedAt: '2026-11-02T10:00:00Z',
    archived: false,
    avatarUrl: 'https://avatars.githubusercontent.com/u/1?v=4',
    addedAt: '2026-12-01',
  };
  const file: StatsFile = { fetchedAt: '2026-12-17', entries: { zed: entry, alpha: entry } };
  const text = serializeStats(file);
  assert.ok(text.indexOf('"alpha"') < text.indexOf('"zed"'));
  assert.deepEqual(statsFileSchema.parse(JSON.parse(text)), file);
});
