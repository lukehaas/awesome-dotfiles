import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareBy, DEFAULT_SORT, isSortKey, SORTS, type Sortable } from './sort.ts';

const setups: Sortable[] = [
  { name: 'beta', stars: 10, pushedAt: '2026-01-01T00:00:00Z', addedAt: '2026-12-01' },
  { name: 'Alpha', stars: 10, pushedAt: '2026-06-01T00:00:00Z', addedAt: '2026-12-05' },
  { name: 'gamma' },
  { name: 'delta', stars: 500, pushedAt: '2025-01-01T00:00:00Z', addedAt: '2026-11-30' },
];
const order = (key: Parameters<typeof compareBy>[0]) => [...setups].sort(compareBy(key)).map((s) => s.name);

test('stars by default; ties by name; missing values last', () => {
  assert.equal(DEFAULT_SORT, SORTS[0].key);
  assert.deepEqual(order('stars'), ['delta', 'Alpha', 'beta', 'gamma']);
});

test('updated, added and name orders', () => {
  assert.deepEqual(order('updated'), ['Alpha', 'beta', 'delta', 'gamma']);
  assert.deepEqual(order('added'), ['Alpha', 'beta', 'delta', 'gamma']);
  assert.deepEqual(order('name'), ['Alpha', 'beta', 'delta', 'gamma']);
});

test('isSortKey', () => {
  assert.ok(isSortKey('updated'));
  assert.ok(!isSortKey('bogus'));
  assert.ok(!isSortKey(null));
});
