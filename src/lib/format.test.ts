import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compactNumber, joinList, plural, timeAgo } from './format.ts';

test('plural', () => {
  assert.equal(plural(1, 'setup'), '1 setup');
  assert.equal(plural(0, 'setup'), '0 setups');
  assert.equal(plural(36, 'setup'), '36 setups');
});

test('joinList', () => {
  assert.equal(joinList([]), '');
  assert.equal(joinList(['macOS']), 'macOS');
  assert.equal(joinList(['macOS', 'Linux']), 'macOS and Linux');
  assert.equal(joinList(['macOS', 'Linux', 'Windows']), 'macOS, Linux and Windows');
});

test('compactNumber', () => {
  assert.equal(compactNumber(0), '0');
  assert.equal(compactNumber(980), '980');
  assert.equal(compactNumber(1543), '1.5K');
  assert.equal(compactNumber(31528), '31.5K');
});

test('timeAgo, relative to the stats date', () => {
  const now = '2026-12-17';
  assert.equal(timeAgo('2026-12-17T08:00:00Z', now), 'today');
  assert.equal(timeAgo('2026-12-16T00:00:00Z', now), 'yesterday');
  assert.equal(timeAgo('2026-12-13T00:00:00Z', now), '4 days ago');
  assert.equal(timeAgo('2026-12-07T00:00:00Z', now), 'last week');
  assert.equal(timeAgo('2026-11-26T00:00:00Z', now), '3 weeks ago');
  assert.equal(timeAgo('2026-09-14T05:42:44Z', now), '3 months ago');
  assert.equal(timeAgo('2021-05-17T17:45:23Z', now), '5 years ago');
});
