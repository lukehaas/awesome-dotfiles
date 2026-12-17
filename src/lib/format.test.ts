import assert from 'node:assert/strict';
import { test } from 'node:test';
import { joinList, plural } from './format.ts';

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
