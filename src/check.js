// The breach -> request step of the threshold check, written against injected
// functions (`deps`) so the de-duplication rules are unit-tested without Forge.
//
// Rules:
//   * Only CRITICAL rows open requests.
//   * At most one open request per site x item. The open request's key is
//     stored under request:{site}:{item}; while that request is open we skip.
//   * Once the request is resolved (status category "done") or deleted, the
//     stored key is cleared and the next breach opens a fresh request.
//   * A failure on one row is recorded and does not stop the others.
//   * Teamwork Graph publishing is best-effort: a graph failure never undoes
//     or blocks the JSM request.

import { requestKey } from './keys.js';

/**
 * @param {Array} rows      board rows from buildBoard()
 * @param {Object} deps     { getValue, setValue, deleteValue, isRequestOpen,
 *                            createRequest(row), publishBrief(row, request), now }
 * @returns {{ opened: [], skipped: [], errors: [] }}
 */
export async function processBreaches(rows, deps) {
  const opened = [];
  const skipped = [];
  const errors = [];

  for (const row of rows.filter((r) => r.status === 'critical')) {
    const key = requestKey(row.siteId, row.itemId);
    const label = { siteId: row.siteId, itemId: row.itemId };
    try {
      const existing = await deps.getValue(key);
      if (existing) {
        if (await deps.isRequestOpen(existing.issueKey)) {
          skipped.push({ ...label, issueKey: existing.issueKey, reason: 'open request exists' });
          continue;
        }
        await deps.deleteValue(key); // resolved or deleted: allow a new one
      }

      const request = await deps.createRequest(row);
      const record = { ...request, openedAt: deps.now(), hoursAtOpen: row.hoursToRunOut, graph: null };
      // Save the key immediately, before the graph call, so a graph failure
      // can never cause a duplicate request on the next run.
      await deps.setValue(key, record);

      try {
        record.graph = await deps.publishBrief(row, request);
      } catch (e) {
        record.graph = { published: false, reason: e.message };
      }
      await deps.setValue(key, record);
      opened.push({ ...label, issueKey: request.issueKey, url: request.url, via: request.via, graph: record.graph });
    } catch (e) {
      errors.push({ ...label, error: e.message });
    }
  }
  return { opened, skipped, errors };
}
