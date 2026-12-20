import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DAY_MS, averageDailyUsage, projectHours, statusFor, assess, quantityNeeded,
} from '../src/engine.js';

const NOW = Date.UTC(2026, 11, 20, 12);
const daily = (counts) => counts.map((count, i) => ({ ts: NOW - (counts.length - 1 - i) * DAY_MS, count }));

test('steady usage of 10/day', () => {
  const logs = daily([100, 90, 80, 70, 60, 50, 40, 30]);
  assert.equal(Math.round(averageDailyUsage(logs, NOW)), 10);
});

test('restock interval is skipped, not counted as negative usage', () => {
  const logs = daily([50, 40, 30, 120, 110, 100, 90, 80]);
  assert.equal(Math.round(averageDailyUsage(logs, NOW)), 10);
});

test('not enough history returns null and unknown status', () => {
  assert.equal(averageDailyUsage([{ ts: NOW, count: 5 }], NOW), null);
  assert.equal(assess([{ ts: NOW, count: 5 }], { now: NOW }).status, 'unknown');
  assert.equal(assess([], { now: NOW }).status, 'unknown');
});

test('projection and cutoffs', () => {
  assert.equal(projectHours(10, 24), 10);
  assert.equal(projectHours(0, 24), 0);
  assert.equal(projectHours(10, 0), Infinity);
  assert.equal(statusFor(11.9), 'critical');
  assert.equal(statusFor(12), 'warning');
  assert.equal(statusFor(47.9), 'warning');
  assert.equal(statusFor(48), 'ok');
  assert.equal(statusFor(Infinity), 'ok');
});

test('assess: site trending to shortage is critical', () => {
  const logs = daily([80, 70, 60, 50, 40, 30, 20, 4]); // ~10.9/day, 4 left
  const a = assess(logs, { now: NOW });
  assert.equal(a.status, 'critical');
  assert.ok(a.hoursToRunOut < 12);
  assert.ok(quantityNeeded(a) > 0);
});

test('assess: counts decay with time since last log', () => {
  const logs = daily([100, 90, 80, 70, 60, 50, 40, 30]);
  const fresh = assess(logs, { now: NOW });
  const later = assess(logs, { now: NOW + 2 * DAY_MS });
  assert.ok(later.hoursToRunOut < fresh.hoursToRunOut);
});

test('only the trailing 7 days count', () => {
  // Heavy usage 10+ days ago, light usage recently.
  const old = [{ ts: NOW - 12 * DAY_MS, count: 1000 }, { ts: NOW - 10 * DAY_MS, count: 200 }];
  const recent = daily([200, 198, 196, 194, 192, 190, 188, 186]);
  assert.equal(Math.round(averageDailyUsage([...old, ...recent], NOW)), 2);
});
