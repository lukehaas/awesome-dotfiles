import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareDetections, formatChange, isDrastic } from './detect-changes.ts';

const d = (tools: string[], os: string[] = []) => ({ os, tools });

test('compareDetections: added, changed and removed entries; identical ones are left out', () => {
  const changes = compareDetections(
    { same: d(['git']), moved: d(['vim'], ['macos']), gone: d(['zsh']) },
    { same: d(['git']), moved: d(['neovim'], ['linux', 'macos']), fresh: d(['fish']) },
  );
  assert.deepEqual(
    changes.map((c) => formatChange(c)),
    ['+ fresh: fish', '- gone: removed', '~ moved: +neovim -vim, os +linux'],
  );
});

test('formatChange uses display names', () => {
  const [change] = compareDetections({ a: d(['nvim']) }, { a: d(['nvim', 'git']) });
  assert.equal(formatChange(change!, (s) => s.toUpperCase()), '~ a: +GIT');
});

test('isDrastic: losing most tools or all of them; gaining is never drastic', () => {
  assert.equal(isDrastic(d(['a', 'b', 'c', 'd', 'e', 'f']), d(['a', 'b', 'c'])), true);
  assert.equal(isDrastic(d(['a', 'b', 'c', 'd', 'e', 'f', 'g']), d(['a', 'b', 'c', 'd'])), false);
  assert.equal(isDrastic(d(['a', 'b']), d(['a'])), false);
  assert.equal(isDrastic(d(['a']), d([])), true);
  assert.equal(isDrastic(d([]), d(['a', 'b', 'c'])), false);
});

test('a drastic change says how much was lost', () => {
  const [change] = compareDetections({ a: d(['a', 'b', 'c', 'd']) }, { a: d(['a']) });
  assert.equal(formatChange(change!), '~ a: -b -c -d (lost 3 of 4 tools)');
});
