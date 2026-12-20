import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBoard, atRisk, summarize } from '../src/board.js';
import { generateSeed } from '../src/seed.js';
import { SITES, ITEMS } from '../src/config.js';

const NOW = Date.UTC(2026, 11, 20, 12);

function historyFrom(snapshots) {
  const h = {};
  for (const s of snapshots) (h[`${s.site}:${s.item}`] ||= []).push({ ts: s.ts, count: s.count });
  return h;
}

test('empty storage gives one unknown row per pair', () => {
  const rows = buildBoard({}, NOW);
  assert.equal(rows.length, SITES.length * ITEMS.length);
  assert.ok(rows.every((r) => r.status === 'unknown'));
});

test('seed: SITE-B oxygen is critical, SITE-C IV fluids is warning, rest ok', () => {
  const rows = buildBoard(historyFrom(generateSeed(NOW)), NOW);
  const by = Object.fromEntries(rows.map((r) => [`${r.siteId}:${r.itemId}`, r]));
  assert.equal(by['SITE-B:oxygen'].status, 'critical', JSON.stringify(by['SITE-B:oxygen']));
  assert.equal(by['SITE-C:iv-fluids'].status, 'warning', JSON.stringify(by['SITE-C:iv-fluids']));
  const others = rows.filter((r) => !['SITE-B:oxygen', 'SITE-C:iv-fluids'].includes(`${r.siteId}:${r.itemId}`));
  assert.deepEqual(others.filter((r) => r.status !== 'ok').map((r) => `${r.siteId}:${r.itemId}:${r.status}:${r.hoursToRunOut}`), []);
  assert.deepEqual(summarize(rows), { critical: 1, warning: 1, ok: 10, unknown: 0 });
  // Worst row sorts first, and is serialisable (no Infinity).
  assert.equal(rows[0].siteId, 'SITE-B');
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(rows)));
});

test('atRisk(24) returns only the critical pair; atRisk(48) adds the warning', () => {
  const rows = buildBoard(historyFrom(generateSeed(NOW)), NOW);
  assert.deepEqual(atRisk(rows, 24).map((r) => r.siteId), ['SITE-B']);
  assert.deepEqual(atRisk(rows, 48).map((r) => r.siteId).sort(), ['SITE-B', 'SITE-C']);
});

test('seed is deterministic', () => {
  assert.deepEqual(generateSeed(NOW), generateSeed(NOW));
});
