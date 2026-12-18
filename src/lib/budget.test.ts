import assert from 'node:assert/strict';
import { test } from 'node:test';
import { budgetShare, measurePage, verdict } from './budget.ts';

test('measurePage counts elements and compresses', () => {
  const html = '<!doctype html><html><body><ul>' + '<li><a href="/x">x</a></li>'.repeat(100) + '</ul></body></html>';
  const size = measurePage(html);
  assert.equal(size.elements, 3 + 200);
  assert.equal(size.bytes, html.length);
  assert.ok(size.gzip < size.bytes && size.brotli < size.bytes);
});

test('verdict: the worse measure decides; warn from 70%', () => {
  const budget = { compressedBytes: 1000, elements: 100 };
  const size = (gzip: number, elements: number) => ({ bytes: 0, brotli: 0, gzip, elements });
  assert.equal(verdict(size(100, 10), budget), 'ok');
  assert.equal(verdict(size(700, 10), budget), 'warn');
  assert.equal(verdict(size(100, 80), budget), 'warn');
  assert.equal(verdict(size(100, 101), budget), 'over');
  assert.equal(budgetShare(size(500, 90), budget), 0.9);
});
