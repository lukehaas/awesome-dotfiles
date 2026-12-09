import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { REAL_CATALOG } from '../test/fixtures.ts';
import { compareDetections, formatChange } from './detect-changes.ts';
import { compileCatalog } from './detect.ts';
import { catalogFingerprint, detectFixtures, listFixtureSlugs, readExpected } from './repo-fixtures.ts';

const catalogSource = readFileSync(join(import.meta.dirname, '..', '..', 'data', 'tools.yml'), 'utf8');

/**
 * Detection over frozen copies of every listed repo must match the reviewed
 * results in src/test/repos/expected.json, so any change to the detector shows
 * exactly which entries gain or lose tools.
 *
 * Skipped while data/tools.yml differs from the one the snapshot was made with:
 * a catalog change's effect is shown in its PR comment instead, and the detect
 * workflow updates the snapshot after it merges.
 */
test('detection on real repos matches src/test/repos/expected.json', async (t) => {
  assert.ok((await listFixtureSlugs()).length > 0, 'no repo fixtures found: run npm run detect:snapshot');
  const expected = await readExpected();
  if (expected.catalog !== catalogFingerprint(catalogSource)) {
    t.skip('data/tools.yml changed since the snapshot (the detect workflow updates it after merge, or run npm run detect:snapshot)');
    return;
  }

  const changes = compareDetections(expected.entries, await detectFixtures(compileCatalog(REAL_CATALOG)));
  const name = (slug: string) => REAL_CATALOG.tools[slug]?.name ?? REAL_CATALOG.os[slug] ?? slug;
  assert.equal(
    changes.length,
    0,
    [
      'Detection results on real repos changed (expected -> now):',
      ...changes.map((change) => formatChange(change, name)),
      '',
      'If this is intended, run `npm run detect:snapshot`, review the diff of src/test/repos/expected.json and commit it.',
    ].join('\n'),
  );
});
