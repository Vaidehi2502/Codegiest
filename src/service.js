// Application service layer: the only place that combines storage and the
// network integrations with the pure engine/board/check logic. Resolvers (UI),
// the scheduled trigger and the Rovo actions all call these functions, so
// they always see the same numbers.

import { siteById, itemById } from './config.js';
import { buildBoard, atRisk, summarize } from './board.js';
import { processBreaches } from './check.js';
import { generateSeed } from './seed.js';
import {
  loadAllHistory, saveCount, setMany, deletePrefixes, queryAll, countKey, latestKey,
  getValue, setValue, deleteValue,
} from './store.js';
import { getSettings, isJsmConfigured } from './settings.js';
import { createResupplyRequest, isRequestOpen } from './jsm.js';
import { publishBrief, getConnection } from './graph.js';

/** Open requests keyed "SITE:item" -> stored request record. */
async function loadOpenRequests() {
  const entries = await queryAll('request:');
  return Object.fromEntries(entries.map(({ key, value }) => [key.slice('request:'.length), value]));
}

/** Current board: one row per site x item (worst first) plus status info. */
export async function getBoard(now = Date.now()) {
  const [history, requests, lastCheck, settings, connection] = await Promise.all([
    loadAllHistory(),
    loadOpenRequests(),
    getValue('meta:lastCheck'),
    getSettings(),
    getConnection(),
  ]);
  const rows = buildBoard(history, now).map((r) => ({
    ...r,
    request: requests[`${r.siteId}:${r.itemId}`] || null,
  }));
  return {
    rows,
    summary: summarize(rows),
    lastCheck: lastCheck || null,
    jsmConfigured: isJsmConfigured(settings),
    graphConnected: Boolean(connection),
    generatedAt: now,
  };
}

/**
 * Validate and store one stock count from the form.
 * Throws an Error with a user-readable message on bad input; the resolver
 * passes that message back to the UI.
 */
export async function logCount({ siteId, itemId, count }, accountId = null) {
  if (!siteById(siteId)) throw new Error(`Unknown site: ${siteId}`);
  if (!itemById(itemId)) throw new Error(`Unknown item: ${itemId}`);
  const n = Number(count);
  if (!Number.isInteger(n) || n < 0 || n > 100000) {
    throw new Error('Count must be a whole number between 0 and 100000.');
  }
  return saveCount({ site: siteId, item: itemId, count: n, by: accountId });
}

/**
 * The threshold check. Runs hourly from the scheduled trigger (as the app)
 * and on demand from "Run check now" (as the clicking user).
 * Critical rows open one JSM request each (de-duplicated), and each new
 * request gets a resupply brief in the Teamwork Graph.
 */
export async function runCheck({ source = 'manual', asUser = false, now = Date.now() } = {}) {
  const [{ rows, summary }, settings] = await Promise.all([getBoard(now), getSettings()]);
  const critical = rows.filter((r) => r.status === 'critical');

  let outcome = { opened: [], skipped: [], errors: [] };
  let note = null;
  if (!isJsmConfigured(settings)) {
    note = 'JSM is not configured yet (Settings tab), so no requests were opened.';
  } else if (critical.length) {
    outcome = await processBreaches(critical, {
      getValue,
      setValue,
      deleteValue,
      isRequestOpen,
      createRequest: (row) => createResupplyRequest(row, settings, { asUser }),
      publishBrief: (row, request) => publishBrief(row, request, settings),
      now: () => now,
    });
  }

  const result = {
    ranAt: now,
    source,
    summary,
    critical: critical.map((r) => ({
      siteId: r.siteId,
      itemId: r.itemId,
      hoursToRunOut: r.hoursToRunOut,
      quantityNeeded: r.quantityNeeded,
      priority: r.priority,
    })),
    requestsOpened: outcome.opened,
    requestsSkipped: outcome.skipped,
    errors: outcome.errors,
    note,
  };
  await setValue('meta:lastCheck', result);
  return result;
}

/** Rows projected to run out within `hours` (Rovo: list_at_risk_sites). */
export async function listAtRisk(hours, now = Date.now()) {
  const { rows } = await getBoard(now);
  return atRisk(rows, hours);
}

/**
 * Wipe counts and load the 14-day synthetic seed. Demo use only.
 * Open-request records are cleared too, so the demo starts clean; the JSM
 * tickets themselves are left alone (resolve or delete them in JSM).
 */
export async function resetDemoData(now = Date.now()) {
  await deletePrefixes(['count:', 'latest:', 'meta:', 'request:']);
  const snapshots = generateSeed(now);
  const entries = snapshots.map((s) => [countKey(s.site, s.item, s.ts), { ...s, by: 'seed' }]);
  // The newest snapshot per pair also goes under `latest:` (see store.js).
  const latest = {};
  for (const s of snapshots) {
    const k = `${s.site}:${s.item}`;
    if (!latest[k] || latest[k].ts < s.ts) latest[k] = s;
  }
  Object.values(latest).forEach((s) => entries.push([latestKey(s.site, s.item), { ...s, by: 'seed' }]));
  await setMany(entries);
  return { written: entries.length };
}
