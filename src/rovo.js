// Rovo action handlers (manifest `action` modules, used by the
// `supply-stock-status` skill). Both read from storage through the same
// service functions as the UI, so the agent and the Supply Board always agree.
//
// Inputs arrive as top-level keys on `payload` and are extracted by the LLM,
// so treat them as untrusted: validate, and never use them for authorization.
// These actions are read-only (actionVerb GET).

import { SITES } from './config.js';
import { getBoard, listAtRisk } from './service.js';

/** Match "SITE-B", "site b", "b", or part of a site name ("Hilltop"). */
export function resolveSite(input) {
  if (!input) return null;
  const q = String(input).trim().toLowerCase();
  if (!q) return null;
  return (
    SITES.find((s) => s.id.toLowerCase() === q) ||
    SITES.find((s) => s.id.toLowerCase() === `site-${q.replace(/^site[\s-]*/, '')}`) ||
    SITES.find((s) => s.name.toLowerCase().includes(q)) ||
    undefined // input given but no match
  );
}

const hoursText = (r) => (r.noUsage ? 'no recent usage' : r.hoursToRunOut == null ? 'not enough data' : `${r.hoursToRunOut.toFixed(1)} hours`);

/** Compact row for the agent: plain fields, no internal ids beyond site/item. */
const toAgentRow = (r) => ({
  site: `${r.siteName} (${r.siteId})`,
  item: r.itemName,
  lastCount: r.count == null ? null : `${r.count} ${r.unit}`,
  projectedRunOut: hoursText(r),
  hoursToRunOut: r.hoursToRunOut == null ? null : Math.round(r.hoursToRunOut * 10) / 10,
  status: r.status,
  openResupplyRequest: r.request?.issueKey || null,
});

/** get_stock_status(site?) */
export async function getStockStatus(payload) {
  const site = resolveSite(payload?.site);
  if (site === undefined) {
    return { error: `Unknown site "${payload.site}". Known sites: ${SITES.map((s) => `${s.name} (${s.id})`).join(', ')}.` };
  }
  const { rows, summary, lastCheck } = await getBoard();
  const selected = site ? rows.filter((r) => r.siteId === site.id) : rows;
  return {
    note: 'Synthetic demo data. Status: critical < 12h, warning < 48h to projected run-out.',
    scope: site ? `${site.name} (${site.id})` : 'all sites',
    summary: site ? undefined : summary,
    lastCheckAt: lastCheck ? new Date(lastCheck.ranAt).toISOString() : null,
    items: selected.map(toAgentRow),
  };
}

/** list_at_risk_sites(hours) */
export async function listAtRiskSites(payload) {
  const hours = Number(payload?.hours ?? 24);
  if (!Number.isFinite(hours) || hours <= 0 || hours > 24 * 60) {
    return { error: 'hours must be a number between 0 and 1440.' };
  }
  const rows = await listAtRisk(hours);
  // Group by site so "which sites" questions get a site-level answer.
  const bySite = {};
  for (const r of rows) {
    (bySite[r.siteId] ||= { site: `${r.siteName} (${r.siteId})`, location: r.location, items: [] }).items.push(
      toAgentRow(r)
    );
  }
  return {
    note: 'Synthetic demo data. Projection = latest count / average daily use over the last 7 days.',
    withinHours: hours,
    atRiskSiteCount: Object.keys(bySite).length,
    sites: Object.values(bySite),
  };
}
