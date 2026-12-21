// Unit tests for the Rovo action handlers (src/rovo.js).
//
// These cover the agent's *pure* logic — site resolution and the input
// guards — without any Forge runtime. The guards deliberately reject bad
// input BEFORE any storage read, so getStockStatus / listAtRiskSites can be
// exercised here even though @forge/kvs is not available under `node --test`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveSite, getStockStatus, listAtRiskSites } from '../src/rovo.js';

// --- resolveSite: every way the LLM might name SITE-B (Hilltop Field Hospital) ---

test('resolveSite matches an exact id, case-insensitively', () => {
  assert.equal(resolveSite('SITE-B')?.id, 'SITE-B');
  assert.equal(resolveSite('site-b')?.id, 'SITE-B');
});

test('resolveSite matches a bare site letter', () => {
  assert.equal(resolveSite('b')?.id, 'SITE-B');
  assert.equal(resolveSite('A')?.id, 'SITE-A');
});

test('resolveSite matches the spaced "site b" form', () => {
  assert.equal(resolveSite('site b')?.id, 'SITE-B');
  assert.equal(resolveSite('  SITE C ')?.id, 'SITE-C');
});

test('resolveSite matches part of a site name', () => {
  assert.equal(resolveSite('Hilltop')?.id, 'SITE-B');
  assert.equal(resolveSite('riverside')?.id, 'SITE-A');
});

test('resolveSite: no input -> null (all sites); named-but-unknown -> undefined (a miss)', () => {
  // The null-vs-undefined distinction is load-bearing: null means "the caller
  // named no site, so return all of them"; undefined means "they named one we
  // could not find", which the actions turn into an error.
  assert.equal(resolveSite(null), null);
  assert.equal(resolveSite(undefined), null);
  assert.equal(resolveSite(''), null);
  assert.equal(resolveSite('   '), null);
  assert.equal(resolveSite('Narnia'), undefined);
  assert.equal(resolveSite('SITE-Z'), undefined);
});

// --- Input guards reject before any storage read ---

test('getStockStatus rejects an unknown site before touching storage', async () => {
  const res = await getStockStatus({ site: 'Narnia' });
  assert.ok(res.error, 'expected an error for an unknown site');
  assert.match(res.error, /Unknown site/);
  // The known sites are listed to help the agent correct itself.
  assert.match(res.error, /Hilltop Field Hospital \(SITE-B\)/);
});

test('listAtRiskSites rejects an out-of-range hours value before touching storage', async () => {
  for (const hours of [0, -5, 24 * 60 + 1, 'not-a-number', NaN]) {
    const res = await listAtRiskSites({ hours });
    assert.ok(res.error, `expected an error for hours=${String(hours)}`);
    assert.match(res.error, /between 0 and 1440/);
  }
});
