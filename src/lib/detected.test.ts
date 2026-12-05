import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectedFileSchema, resolveSetup, serializeDetected } from './detected.ts';

test('resolveSetup: detected + tools - ignore; os override replaces detection', () => {
  const detected = { os: ['macos'], tools: ['home-manager', 'neovim', 'zsh'] };
  assert.deepEqual(resolveSetup({}, detected), detected);
  assert.deepEqual(resolveSetup({ tools: ['dwm'], ignore: ['home-manager'] }, detected), {
    os: ['macos'],
    tools: ['dwm', 'neovim', 'zsh'],
  });
  assert.deepEqual(resolveSetup({ os: ['linux', 'macos'] }, detected).os, ['linux', 'macos']);
});

test('resolveSetup works before an entry has been scanned', () => {
  assert.deepEqual(resolveSetup({ tools: ['st'] }), { os: [], tools: ['st'] });
});

test('serializeDetected sorts entries for stable diffs and round-trips', () => {
  const file = {
    catalog: 'abc',
    entries: {
      zed: { repo: 'https://x/z', commit: '1', os: [], tools: [] },
      alpha: { repo: 'https://x/a', commit: '2', os: ['linux'], tools: ['zsh'] },
    },
  };
  const text = serializeDetected(file);
  assert.ok(text.indexOf('"alpha"') < text.indexOf('"zed"'));
  assert.ok(text.endsWith('\n'));
  assert.deepEqual(detectedFileSchema.parse(JSON.parse(text)), file);
});
