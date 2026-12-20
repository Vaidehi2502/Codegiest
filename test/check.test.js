import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processBreaches } from '../src/check.js';
import { buildBoard } from '../src/board.js';
import { generateSeed } from '../src/seed.js';
import { buildRequestFields, buildBriefDocument } from '../src/payloads.js';

const NOW = Date.UTC(2026, 11, 20, 12);
const history = {};
for (const s of generateSeed(NOW)) (history[`${s.site}:${s.item}`] ||= []).push(s);
const rows = buildBoard(history, NOW);

/** In-memory fake of storage + JSM + graph. */
function fakeDeps({ failGraph = false } = {}) {
  const kv = new Map();
  const issues = new Map(); // key -> 'open' | 'done'
  let n = 0;
  return {
    kv,
    issues,
    getValue: async (k) => kv.get(k),
    setValue: async (k, v) => void kv.set(k, structuredClone(v)),
    deleteValue: async (k) => void kv.delete(k),
    isRequestOpen: async (key) => issues.get(key) === 'open',
    createRequest: async () => {
      const issueKey = `RES-${++n}`;
      issues.set(issueKey, 'open');
      return { issueKey, issueId: String(n), url: `https://x/${issueKey}`, via: 'servicedesk' };
    },
    publishBrief: async () => {
      if (failGraph) throw new Error('graph down');
      return { published: true };
    },
    now: () => NOW,
  };
}

test('a breach opens exactly one request; a second run does not open another', async () => {
  const deps = fakeDeps();
  const first = await processBreaches(rows, deps);
  assert.deepEqual(first.opened.map((o) => `${o.siteId}:${o.itemId}:${o.issueKey}`), ['SITE-B:oxygen:RES-1']);
  const second = await processBreaches(rows, deps);
  assert.equal(second.opened.length, 0);
  assert.deepEqual(second.skipped.map((s) => s.issueKey), ['RES-1']);
  assert.equal(deps.issues.size, 1);
});

test('after the request is resolved, a new breach opens a new request', async () => {
  const deps = fakeDeps();
  await processBreaches(rows, deps);
  deps.issues.set('RES-1', 'done');
  const again = await processBreaches(rows, deps);
  assert.deepEqual(again.opened.map((o) => o.issueKey), ['RES-2']);
});

test('graph failure keeps the request key, so no duplicate next run', async () => {
  const deps = fakeDeps({ failGraph: true });
  const first = await processBreaches(rows, deps);
  assert.equal(first.opened[0].graph.published, false);
  const second = await processBreaches(rows, deps);
  assert.equal(second.opened.length, 0);
});

test('JSM failure is reported per row and nothing is stored', async () => {
  const deps = fakeDeps();
  deps.createRequest = async () => {
    throw new Error('JSM 400');
  };
  const res = await processBreaches(rows, deps);
  assert.deepEqual(res.errors, [{ siteId: 'SITE-B', itemId: 'oxygen', error: 'JSM 400' }]);
  assert.equal(deps.kv.size, 0);
});

test('request fields carry site, item, quantity, protocol; priority optional', () => {
  const row = rows[0];
  const f = buildRequestFields(row, { protocolUrl: 'https://x.atlassian.net/wiki/p/1' });
  assert.match(f.summary, /Oxygen cylinders.*SITE-B/);
  assert.match(f.description, /Quantity needed/);
  assert.match(f.description, /Handling protocol: https:\/\/x/);
  assert.deepEqual(f.priority, { name: row.priority });
  assert.equal(buildRequestFields(row, { includePriority: false }).priority, undefined);
});

test('graph brief document is associated with the JSM issue', () => {
  const doc = buildBriefDocument(rows[0], { issueKey: 'RES-1', url: 'https://x/RES-1' }, { now: NOW });
  assert.equal(doc.id, 'resupply-brief-RES-1');
  assert.deepEqual(doc.associations.set, [{ associationType: 'issueIdOrKeys', values: ['RES-1'] }]);
  assert.equal(doc['atlassian:document'].type.category, 'DOCUMENT');
  assert.equal(doc.permissions[0].accessControls[0].principals[0].type, 'ATLASSIAN_WORKSPACE');
  for (const f of ['schemaVersion', 'id', 'updateSequenceNumber', 'displayName', 'url', 'createdAt', 'lastUpdatedAt']) {
    assert.ok(doc[f] != null, f);
  }
});
