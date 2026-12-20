// Thin wrapper around Forge Key-Value Storage (@forge/kvs).
//
// Key layout (all keys are plain strings):
//   count:{site}:{item}:{ts}   one stock-count snapshot, value { count, ts, by }
//   latest:{site}:{item}       copy of the most recent snapshot (see below)
//   request:{site}:{item}      open JSM request for this pair (phase 4)
//   meta:lastCheck             summary of the most recent threshold check
//
// Why `latest:`? kvs.query() is *eventually* consistent, so a count logged a
// moment ago may be missing from a prefix query. kvs.get() is *strongly*
// consistent, so we keep the newest snapshot under a fixed key too and merge
// it in when building history. That way the table updates immediately after
// someone logs a count.

import { kvs, WhereConditions } from '@forge/kvs';

const PAGE_SIZE = 100; // max results per kvs query page

import { countKey, latestKey } from './keys.js';
export { countKey, latestKey, requestKey } from './keys.js';

/** Fetch every key/value pair that starts with `prefix`, following cursors. */
export async function queryAll(prefix) {
  const results = [];
  let cursor;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(PAGE_SIZE);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany();
    results.push(...page.results);
    cursor = page.nextCursor;
  } while (cursor);
  return results;
}

/** Save one stock count and update the `latest:` pointer. */
export async function saveCount({ site, item, count, ts = Date.now(), by = null }) {
  const value = { site, item, count, ts, by };
  await kvs.set(countKey(site, item, ts), value);

  // Only move the pointer forward; a back-dated entry must not replace a newer one.
  const current = await kvs.get(latestKey(site, item));
  if (!current || current.ts <= ts) {
    await kvs.set(latestKey(site, item), value);
  }
  return value;
}

/**
 * All count snapshots, grouped as { "SITE-A:oxygen": [{ts, count}, ...] }.
 * One paginated query covers every site and item, which is far cheaper than
 * one query per pair. `latest:` entries are merged in to cover query lag.
 */
export async function loadAllHistory() {
  const [counts, latest] = await Promise.all([queryAll('count:'), queryAll('latest:')]);
  const groups = {};
  const add = (v) => {
    const k = `${v.site}:${v.item}`;
    (groups[k] ||= new Map()).set(v.ts, { ts: v.ts, count: v.count });
  };
  counts.forEach(({ value }) => add(value));
  latest.forEach(({ value }) => add(value));
  // Map -> array, de-duplicated by timestamp.
  return Object.fromEntries(Object.entries(groups).map(([k, m]) => [k, [...m.values()]]));
}

/** Write many entries in small parallel batches (resolvers time out at 25s). */
export async function setMany(entries, batchSize = 20) {
  for (let i = 0; i < entries.length; i += batchSize) {
    await Promise.all(entries.slice(i, i + batchSize).map(([k, v]) => kvs.set(k, v)));
  }
}

/** Delete every key under the given prefixes (used by "Reset demo data"). */
export async function deletePrefixes(prefixes, batchSize = 20) {
  for (const prefix of prefixes) {
    const keys = (await queryAll(prefix)).map((r) => r.key);
    for (let i = 0; i < keys.length; i += batchSize) {
      await Promise.all(keys.slice(i, i + batchSize).map((k) => kvs.delete(k)));
    }
  }
}

export const getValue = (key) => kvs.get(key);
export const setValue = (key, value) => kvs.set(key, value);
export const deleteValue = (key) => kvs.delete(key);
