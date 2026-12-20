// Pure builders for the outbound payloads: the JSM request body and the
// Teamwork Graph "resupply brief" document. No Forge imports, so they are
// unit-tested directly and the network code in jsm.js / graph.js stays thin.

/** Hours as a short human string for summaries ("7.6 h"). */
const fmtHours = (h) => (h == null ? 'unknown' : `${h.toFixed(1)} h`);

/**
 * requestFieldValues for POST /rest/servicedeskapi/request.
 * Site, item and quantity go into the summary and description so the request
 * type needs no custom fields. jsm.js drops any field the request type does
 * not expose (and moves the description to an internal comment if needed).
 */
export function buildRequestFields(row, { protocolUrl = null, includePriority = true } = {}) {
  const summary =
    `Resupply ${row.itemName} at ${row.siteName} (${row.siteId}): ` +
    `runs out in ~${fmtHours(row.hoursToRunOut)}`;
  const lines = [
    'Opened automatically by Supply Board (synthetic demo data).',
    '',
    `Site: ${row.siteName} (${row.siteId}), ${row.location}`,
    `Item: ${row.itemName}`,
    `Last count: ${row.count} ${row.unit}`,
    `Average daily use (7 days): ${row.dailyUsage?.toFixed(1) ?? 'unknown'} ${row.unit}/day`,
    `Projected run-out: ${fmtHours(row.hoursToRunOut)}`,
    `Quantity needed (7 days cover): ${row.quantityNeeded} ${row.unit}`,
    `Priority: ${row.priority}`,
  ];
  if (protocolUrl) lines.push('', `Handling protocol: ${protocolUrl}`);
  const fields = { summary, description: lines.join('\n') };
  if (includePriority) fields.priority = { name: row.priority };
  return fields;
}

/**
 * A Teamwork Graph `atlassian:document` object describing one resupply
 * request, associated with the JSM work item. Field names follow the
 * @forge/teamwork-graph DocumentObject type.
 *
 * Sites and items are not graph object types, so they live in the document's
 * text and labels; the protocol page is linked from the content.
 */
export function buildBriefDocument(row, request, { protocolUrl = null, now = Date.now() } = {}) {
  const iso = new Date(now).toISOString();
  const text = [
    `Resupply brief: ${row.itemName} at ${row.siteName} (${row.siteId}).`,
    `Request ${request.issueKey}. Projected run-out ${fmtHours(row.hoursToRunOut)}.`,
    `Need ${row.quantityNeeded} ${row.unit}. Priority ${row.priority}.`,
    protocolUrl ? `Handling protocol: ${protocolUrl}` : 'No handling protocol configured.',
  ].join('\n');
  return {
    schemaVersion: '2.0',
    // Stable per request, so re-publishing updates rather than duplicates.
    id: `resupply-brief-${request.issueKey}`,
    updateSequenceNumber: now,
    displayName: `Resupply brief: ${row.itemName} at ${row.siteId} (${request.issueKey})`,
    description: `Projected run-out ${fmtHours(row.hoursToRunOut)}; need ${row.quantityNeeded} ${row.unit}.`,
    url: request.url,
    createdAt: iso,
    lastUpdatedAt: iso,
    // Visible to everyone in the workspace (synthetic data, no restrictions).
    permissions: [{ accessControls: [{ principals: [{ type: 'ATLASSIAN_WORKSPACE' }] }] }],
    associations: {
      lastUpdatedAt: iso,
      updateSequenceNumber: now,
      set: [{ associationType: 'issueIdOrKeys', values: [request.issueKey] }],
    },
    'atlassian:document': {
      type: { category: 'DOCUMENT', mimeType: 'text/plain' },
      content: { mimeType: 'text/plain', text },
      labels: ['supply-board', `site-${row.siteId.toLowerCase()}`, `item-${row.itemId}`, `priority-${row.priority.toLowerCase()}`],
      ...(protocolUrl ? { exportLinks: [{ mimeType: 'text/html', url: protocolUrl }] } : {}),
    },
  };
}
