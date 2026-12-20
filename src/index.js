// Entry points referenced by `handler:` lines in manifest.yml.

import { runCheck } from './service.js';

// UI resolvers for the Supply Board global page.
export { handler } from './resolvers';

// Rovo actions (used by the supply-stock-status skill).
export { getStockStatus, listAtRiskSites } from './rovo.js';

// Teamwork Graph connector lifecycle.
export { onConnectionChange } from './graph.js';

/**
 * Scheduled trigger (hourly, see manifest.yml). Runs as the app, with no
 * user context. Return values are ignored and failures are not retried, so
 * we log the outcome and swallow errors to keep the logs readable.
 */
export async function scheduledCheck() {
  try {
    const result = await runCheck({ source: 'schedule', asUser: false });
    console.log(
      'Scheduled check',
      JSON.stringify(result.summary),
      `opened=${result.requestsOpened.length} skipped=${result.requestsSkipped.length} errors=${result.errors.length}`,
      result.note || ''
    );
    result.errors.forEach((e) => console.error('Check error', JSON.stringify(e)));
  } catch (e) {
    console.error('Scheduled check failed', e);
  }
}
