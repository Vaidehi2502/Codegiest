// Threshold engine: pure functions, no Forge imports, so the UI resolver,
// the scheduled trigger, and the Rovo actions all share exactly this logic.

export const DAY_MS = 24 * 60 * 60 * 1000;
export const WINDOW_DAYS = 7;

// Placeholder cutoffs from the plan; tune against seed data.
export const DEFAULT_CUTOFFS = { criticalHours: 12, warningHours: 48 };

/**
 * Average daily usage over the trailing window.
 * Logs are stock-level snapshots ({ ts, count }). Usage is the sum of drops
 * between consecutive snapshots; a rise is a delivery, so that interval is
 * skipped rather than counted as negative usage.
 * Returns null when there isn't enough history to project.
 */
export function averageDailyUsage(logs, now = Date.now(), windowDays = WINDOW_DAYS) {
  const start = now - windowDays * DAY_MS;
  // Include the last snapshot before the window so the first in-window drop counts.
  const sorted = [...logs].sort((a, b) => a.ts - b.ts);
  const firstIn = sorted.findIndex((l) => l.ts >= start);
  if (firstIn === -1) return null;
  const series = sorted.slice(Math.max(0, firstIn - 1)).filter((l) => l.ts <= now);
  if (series.length < 2) return null;

  let consumed = 0;
  let spanMs = 0;
  for (let i = 1; i < series.length; i++) {
    const prev = series[i - 1];
    const cur = series[i];
    const from = Math.max(prev.ts, start);
    if (cur.count <= prev.count) {
      // Prorate a drop that straddles the window start.
      const frac = (cur.ts - from) / (cur.ts - prev.ts || 1);
      consumed += (prev.count - cur.count) * frac;
      spanMs += cur.ts - from;
    }
  }
  if (spanMs < DAY_MS / 4) return null; // under 6h of usable history: too noisy
  return consumed / (spanMs / DAY_MS);
}

export function projectHours(count, dailyUsage) {
  if (dailyUsage == null) return null;
  if (count <= 0) return 0;
  if (dailyUsage <= 0) return Infinity;
  return count / (dailyUsage / 24);
}

export function statusFor(hours, cutoffs = DEFAULT_CUTOFFS) {
  if (hours == null) return 'unknown';
  if (hours < cutoffs.criticalHours) return 'critical';
  if (hours < cutoffs.warningHours) return 'warning';
  return 'ok';
}

/** Full assessment for one site+item. */
export function assess(logs, { now = Date.now(), cutoffs = DEFAULT_CUTOFFS } = {}) {
  const latest = logs.reduce((a, b) => (!a || b.ts > a.ts ? b : a), null);
  if (!latest) {
    return { count: null, lastLoggedAt: null, dailyUsage: null, hoursToRunOut: null, status: 'unknown' };
  }
  const dailyUsage = averageDailyUsage(logs, now);
  // Project from the latest count, minus usage since it was logged.
  const elapsedDays = Math.max(0, (now - latest.ts) / DAY_MS);
  const estimatedNow = dailyUsage == null ? latest.count : Math.max(0, latest.count - dailyUsage * elapsedDays);
  const hoursToRunOut = projectHours(estimatedNow, dailyUsage);
  return {
    count: latest.count,
    lastLoggedAt: latest.ts,
    dailyUsage,
    hoursToRunOut,
    status: statusFor(hoursToRunOut, cutoffs),
  };
}

/** Quantity to request: enough to cover `coverDays` of usage on top of what's left. */
export function quantityNeeded(assessment, coverDays = 7) {
  const { dailyUsage, count } = assessment;
  if (!dailyUsage) return 0;
  return Math.max(0, Math.ceil(dailyUsage * coverDays - (count ?? 0)));
}

export function priorityFor(hours) {
  if (hours == null) return 'Medium';
  if (hours < 6) return 'Highest';
  if (hours < 12) return 'High';
  return 'Medium';
}
