// Teamwork Graph connector (limited scope, see README).
//
// Forge apps can only write to the Teamwork Graph through a `graph:connector`
// using Atlassian's predefined object types. There is no "site" or
// "inventory item" type, so this app writes one `atlassian:document` per
// resupply request (a "resupply brief") and associates it with the JSM work
// item. Sites and items stay in Forge storage.
//
// Writes need a connection: a Jira admin enables the connector under
// Connected apps, which calls onConnectionChange with a connectionId that we
// store. Until then, publishing is skipped and the UI says so.

import { graph } from '@forge/teamwork-graph';
import { buildBriefDocument } from './payloads.js';
import { getValue, setValue, deleteValue } from './store.js';

const CONNECTION_KEY = 'twg:connection';

/** Connector lifecycle handler (manifest: graph:connector datasource). */
export async function onConnectionChange(request) {
  // The docs show the fields both at top level and under `body`; accept both.
  const evt = request?.body ?? request ?? {};
  console.log('Teamwork Graph connection change', evt.action, evt.connectionId);
  if (evt.action === 'DELETED') {
    await deleteValue(CONNECTION_KEY);
  } else if (evt.connectionId) {
    await setValue(CONNECTION_KEY, { connectionId: evt.connectionId, name: evt.name, at: Date.now() });
  }
  return { success: true };
}

export const getConnection = () => getValue(CONNECTION_KEY);

/**
 * Write (or update) the brief for one request.
 * @returns {{ published: boolean, reason?: string, objectId?: string }}
 */
export async function publishBrief(row, request, settings) {
  const conn = await getConnection();
  if (!conn) return { published: false, reason: 'Teamwork Graph connector is not connected yet.' };

  const doc = buildBriefDocument(row, request, { protocolUrl: settings.protocols?.[row.itemId] || null });
  const res = await graph.setObjects({ objects: [doc], connectionId: conn.connectionId });
  const rejected = res.results?.rejected || [];
  if (!res.success || rejected.length) {
    const why = res.error || rejected.flatMap((r) => r.errors.map((e) => `${e.key}: ${e.message}`)).join('; ');
    console.error('Teamwork Graph setObjects failed', why, JSON.stringify(res.originalError ?? ''));
    return { published: false, reason: why || 'Rejected by Teamwork Graph.' };
  }
  return { published: true, objectId: doc.id };
}
