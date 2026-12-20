// Jira Service Management integration: list service desks / request types
// (for the settings dropdowns), open a resupply request, and check whether a
// previously opened request is still open (for de-duplication).
//
// Identity: `api.asUser()` when a person clicked a button (their JSM
// permissions apply), `api.asApp()` for the hourly scheduled trigger, which
// has no user. Whether JSM accepts app-raised customer requests on a given
// site depends on its customer permissions; if the servicedesk endpoint
// refuses the app, we fall back to creating a plain Jira issue of the same
// issue type in the service project and report that in the check result.

import api, { route } from '@forge/api';
import { buildRequestFields } from './payloads.js';

const client = (asUser) => (asUser ? api.asUser() : api.asApp());

async function json(res, what) {
  if (res.ok) return res.status === 204 ? null : res.json();
  const body = await res.text();
  const err = new Error(`${what} failed (${res.status}): ${body.slice(0, 300)}`);
  err.status = res.status;
  throw err;
}

/** Service desks visible to the current user: [{ id, projectKey, projectName }]. */
export async function listServiceDesks() {
  const res = await api.asUser().requestJira(route`/rest/servicedeskapi/servicedesk?limit=50`, {
    headers: { Accept: 'application/json' },
  });
  const data = await json(res, 'List service desks');
  return data.values.map((d) => ({ id: d.id, projectId: d.projectId, projectKey: d.projectKey, projectName: d.projectName }));
}

/** Request types in a service desk: [{ id, name, issueTypeId }]. */
export async function listRequestTypes(serviceDeskId) {
  const res = await api
    .asUser()
    .requestJira(route`/rest/servicedeskapi/servicedesk/${serviceDeskId}/requesttype?limit=100`, {
      headers: { Accept: 'application/json' },
    });
  const data = await json(res, 'List request types');
  return data.values.map((t) => ({ id: t.id, name: t.name, issueTypeId: t.issueTypeId }));
}

/**
 * Open a resupply request for one board row.
 * @returns {{ issueKey, issueId, url, via: 'servicedesk' | 'jira-fallback' }}
 */
export async function createResupplyRequest(row, settings, { asUser = false } = {}) {
  const { serviceDeskId, requestTypeId } = settings;
  const protocolUrl = settings.protocols?.[row.itemId] || null;

  // Request types only accept the fields configured on them (JSM rejects the
  // whole request otherwise), so send just the ones this type exposes.
  const allowed = await requestTypeFieldIds(serviceDeskId, requestTypeId, asUser);
  const all = buildRequestFields(row, { protocolUrl });
  const fields = Object.fromEntries(Object.entries(all).filter(([id]) => allowed.has(id)));
  if (!fields.summary) fields.summary = all.summary; // always required by JSM

  const res = await client(asUser).requestJira(route`/rest/servicedeskapi/request`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ serviceDeskId, requestTypeId, requestFieldValues: fields }),
  });
  if (res.ok) {
    const r = await res.json();
    // No Description field on this request type: keep the details anyway,
    // as an internal comment (visible to agents, not to portal customers).
    if (!fields.description) {
      await addInternalComment(r.issueKey, all.description, asUser).catch((e) =>
        console.error(`Could not add details comment to ${r.issueKey}`, e)
      );
    }
    return { issueKey: r.issueKey, issueId: r.issueId, url: r._links?.agent || r._links?.web, via: 'servicedesk' };
  }
  if (!asUser && (res.status === 401 || res.status === 403)) {
    return createViaJira(row, settings, protocolUrl);
  }
  return json(res, 'Create JSM request'); // throws with the JSM error text
}

/** Field ids configured on a request type, e.g. Set { 'summary', 'priority' }. */
async function requestTypeFieldIds(serviceDeskId, requestTypeId, asUser) {
  const data = await json(
    await client(asUser).requestJira(
      route`/rest/servicedeskapi/servicedesk/${serviceDeskId}/requesttype/${requestTypeId}/field`,
      { headers: { Accept: 'application/json' } }
    ),
    'Read request type fields'
  );
  return new Set((data.requestTypeFields || []).map((f) => f.fieldId));
}

/** Internal (agent-only) comment on a request. */
async function addInternalComment(issueKey, body, asUser) {
  return json(
    await client(asUser).requestJira(route`/rest/servicedeskapi/request/${issueKey}/comment`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ body, public: false }),
    }),
    `Comment on ${issueKey}`
  );
}

/** Fallback for app-identity calls JSM refuses: a plain issue in the service project. */
async function createViaJira(row, settings, protocolUrl) {
  const desk = await json(
    await api.asApp().requestJira(route`/rest/servicedeskapi/servicedesk/${settings.serviceDeskId}`, {
      headers: { Accept: 'application/json' },
    }),
    'Read service desk'
  );
  const issueTypeId =
    settings.issueTypeId ||
    (
      await json(
        await api
          .asApp()
          .requestJira(
            route`/rest/servicedeskapi/servicedesk/${settings.serviceDeskId}/requesttype/${settings.requestTypeId}`,
            { headers: { Accept: 'application/json' } }
          ),
        'Read request type'
      )
    ).issueTypeId;

  const { summary, description } = buildRequestFields(row, { protocolUrl, includePriority: false });
  const created = await json(
    await api.asApp().requestJira(route`/rest/api/3/issue`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          project: { id: desk.projectId },
          issuetype: { id: issueTypeId },
          summary,
          // Platform API v3 needs Atlassian Document Format for descriptions.
          description: {
            type: 'doc',
            version: 1,
            content: description.split('\n').map((line) => ({
              type: 'paragraph',
              content: line ? [{ type: 'text', text: line }] : [],
            })),
          },
          labels: ['supply-board'],
        },
      }),
    }),
    'Create Jira issue (fallback)'
  );
  return { issueKey: created.key, issueId: created.id, url: null, via: 'jira-fallback' };
}

/**
 * Is a previously opened request still open? A request counts as closed when
 * its status category is "done" or it no longer exists (deleted).
 */
export async function isRequestOpen(issueKey) {
  const res = await api
    .asApp()
    .requestJira(route`/rest/api/3/issue/${issueKey}?fields=status`, { headers: { Accept: 'application/json' } });
  if (res.status === 404) return false;
  const issue = await json(res, `Read ${issueKey}`);
  return issue.fields?.status?.statusCategory?.key !== 'done';
}

/** Does the current user have Jira admin rights? Gates the settings tab. */
export async function currentUserIsAdmin() {
  const res = await api
    .asUser()
    .requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`, { headers: { Accept: 'application/json' } });
  const data = await json(res, 'Check permissions');
  return Boolean(data.permissions?.ADMINISTER?.havePermission);
}
