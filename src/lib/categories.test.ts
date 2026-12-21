import assert from 'node:assert/strict';
import { test } from 'node:test';
import { REAL_CATALOG } from '../test/fixtures.ts';
import { CATEGORY_STYLE, GROUPS } from './categories.ts';

test('every category in data/tools.yml has a label and a colour group, and nothing else is listed', () => {
  assert.deepEqual(Object.keys(CATEGORY_STYLE).sort(), Object.keys(REAL_CATALOG.categories).sort());
  for (const [slug, style] of Object.entries(CATEGORY_STYLE)) {
    assert.ok(GROUPS.includes(style.group), `${slug}: unknown group ${style.group}`);
    // Keys line up in a fixed column on cards.
    assert.ok(style.label.length <= 10, `${slug}: label "${style.label}" is longer than 10 characters`);
  }
});
