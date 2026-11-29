import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeRepoUrl } from './repo.ts';

test('normalizes host case, www, trailing slashes and .git', () => {
  const expected = 'github.com/luke/dotfiles';
  for (const url of [
    'https://github.com/luke/dotfiles',
    'https://GitHub.com/Luke/Dotfiles',
    'https://www.github.com/luke/dotfiles/',
    'https://github.com/luke/dotfiles.git',
    'https://github.com/luke/dotfiles.git/',
    'https://github.com/luke/dotfiles?tab=readme#top',
  ]) {
    assert.equal(normalizeRepoUrl(url), expected, url);
  }
});

test('keeps different repos and hosts apart', () => {
  assert.notEqual(normalizeRepoUrl('https://github.com/luke/dotfiles'), normalizeRepoUrl('https://github.com/luke/dots'));
  assert.notEqual(normalizeRepoUrl('https://github.com/luke/dotfiles'), normalizeRepoUrl('https://codeberg.org/luke/dotfiles'));
});

test('handles nested paths and sourcehut owners', () => {
  assert.equal(normalizeRepoUrl('https://gitlab.com/Group/Sub/Dotfiles.git'), 'gitlab.com/group/sub/dotfiles');
  assert.equal(normalizeRepoUrl('https://git.sr.ht/~luke/dots'), 'git.sr.ht/~luke/dots');
});
