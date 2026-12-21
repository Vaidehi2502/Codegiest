// Resolver functions called from the Supply Board UI via `invoke()` in
// @forge/bridge. Each one is a thin adapter over the service modules.
//
// Errors are returned as { error: message } instead of thrown, so the UI can
// show a friendly message rather than a generic "resolver failed".

import Resolver from '@forge/resolver';
import { SITES, ITEMS } from '../config.js';
import { getBoard, logCount, runCheck, resetDemoData } from '../service.js';
import { getSettings, saveSettings } from '../settings.js';
import { listServiceDesks, listRequestTypes, currentUserIsAdmin } from '../jsm.js';
import { getConnection } from '../graph.js';

const resolver = new Resolver();

// Wrap a handler so any thrown Error becomes { error } for the UI.
//
// We also emit an entry and a success log here. This wrapper sits in front of
// every resolver the UI can call, so one log line here makes the whole
// page-load path observable in `forge logs` -- even on the happy path, which
// otherwise logs nothing. `req.context` carries the invoking module/user, so
// if the page is reaching the backend at all, these lines will show it.
const safe = (fn) => async (req) => {
  const ctx = req && req.context ? req.context : {};
  console.log('[resolver] invoked', { moduleKey: ctx.moduleKey, accountId: ctx.accountId });
  try {
    const result = await fn(req);
    console.log('[resolver] ok', { moduleKey: ctx.moduleKey });
    return result;
  } catch (e) {
    console.error(e);
    return { error: e.message || 'Something went wrong.' };
  }
};

// Settings and demo-reset change shared state, so they need Jira admin.
// The check runs on the server; never trust a flag sent from the UI.
const adminOnly = (fn) => async (req) => {
  if (!(await currentUserIsAdmin())) throw new Error('Only Jira administrators can do this.');
  return fn(req);
};

/** Sites, items, and whether the viewer may open Settings. */
resolver.define(
  'getConfig',
  safe(async () => ({ sites: SITES, items: ITEMS, isAdmin: await currentUserIsAdmin().catch(() => false) }))
);

/** The table: rows, summary counts, last check, integration status. */
resolver.define('getBoard', safe(async () => getBoard()));

/** Log one count. `context.accountId` is the logged-in user. */
resolver.define(
  'logCount',
  safe(async ({ payload, context }) => ({ saved: await logCount(payload, context.accountId) }))
);

/** "Run check now": same check as the hourly trigger, as the clicking user. */
resolver.define('runCheck', safe(async () => runCheck({ source: 'manual', asUser: true })));

/** Replace all counts with the 14-day synthetic seed. */
resolver.define('resetDemoData', safe(adminOnly(async () => resetDemoData())));

/** Settings tab. */
resolver.define(
  'getSettings',
  safe(adminOnly(async () => ({ settings: await getSettings(), connection: await getConnection() })))
);
resolver.define('saveSettings', safe(adminOnly(async ({ payload }) => ({ settings: await saveSettings(payload) }))));
resolver.define('listServiceDesks', safe(adminOnly(async () => ({ desks: await listServiceDesks() }))));
resolver.define(
  'listRequestTypes',
  safe(adminOnly(async ({ payload }) => ({ types: await listRequestTypes(payload.serviceDeskId) })))
);

export const handler = resolver.getDefinitions();
