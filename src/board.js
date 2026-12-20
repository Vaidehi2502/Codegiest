// Pure functions that turn raw count history into the Supply Board rows.
// No Forge imports here, so this file is unit-tested directly with node:test,
// and the UI resolver, the scheduled trigger and (later) the Rovo actions all
// call the same code. That's what keeps the agent and the UI in agreement.

import { SITES, ITEMS, cutoffsFor } from './config.js';
import { assess, quantityNeeded, priorityFor } from './engine.js';

const STATUS_RANK = { critical: 0, warning: 1, unknown: 2, ok: 3 };

/**
 * Build one row per site x item.
 * @param {Object} history  { "SITE-A:oxygen": [{ts, count}, ...], ... }
 * @param {number} now      epoch ms (injectable for tests)
 */
export function buildBoard(history, now = Date.now()) {
  const rows = [];
  for (const site of SITES) {
    for (const item of ITEMS) {
      const logs = history[`${site.id}:${item.id}`] || [];
      const a = assess(logs, { now, cutoffs: cutoffsFor(item) });
      rows.push({
        siteId: site.id,
        siteName: site.name,
        location: site.location,
        itemId: item.id,
        itemName: item.name,
        unit: item.unit,
        ...a,
        // JSON can't carry Infinity; null + `noUsage` is clearer for the UI.
        hoursToRunOut: Number.isFinite(a.hoursToRunOut) ? a.hoursToRunOut : null,
        noUsage: a.hoursToRunOut === Infinity,
        quantityNeeded: quantityNeeded(a),
        priority: priorityFor(a.hoursToRunOut),
      });
    }
  }
  // Worst first: critical, then warning, then by hours left.
  rows.sort(
    (x, y) =>
      STATUS_RANK[x.status] - STATUS_RANK[y.status] ||
      (x.hoursToRunOut ?? Infinity) - (y.hoursToRunOut ?? Infinity)
  );
  return rows;
}

/** Rows whose projected run-out is under `hours` (used by Rovo and the check). */
export function atRisk(rows, hours) {
  return rows.filter((r) => r.hoursToRunOut != null && r.hoursToRunOut < hours);
}

/** Small summary for headers and the Rovo agent. */
export function summarize(rows) {
  const counts = { critical: 0, warning: 0, ok: 0, unknown: 0 };
  rows.forEach((r) => counts[r.status]++);
  return counts;
}
