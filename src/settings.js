// App settings, stored in Forge KVS under one key and edited from the
// Settings tab (Jira admins only).
//
//   serviceDeskId   JSM service desk that receives resupply requests
//   requestTypeId   the "Resupply request" request type in that desk
//   issueTypeId     cached from the request type (used by the fallback path)
//   protocols       { itemId: Confluence page URL } handling protocol per item

import { ITEMS } from './config.js';
import { getValue, setValue } from './store.js';

const KEY = 'settings';
const EMPTY = { serviceDeskId: null, requestTypeId: null, issueTypeId: null, protocols: {} };

export async function getSettings() {
  return { ...EMPTY, ...((await getValue(KEY)) || {}) };
}

export const isJsmConfigured = (s) => Boolean(s.serviceDeskId && s.requestTypeId);

/** Validate and save. Only known items and http(s) URLs are accepted. */
export async function saveSettings(input) {
  const protocols = {};
  for (const item of ITEMS) {
    const url = (input.protocols?.[item.id] || '').trim();
    if (!url) continue;
    if (!/^https:\/\/[^\s]+$/.test(url)) throw new Error(`Protocol link for ${item.name} must be an https:// URL.`);
    protocols[item.id] = url;
  }
  const clean = {
    serviceDeskId: input.serviceDeskId ? String(input.serviceDeskId) : null,
    requestTypeId: input.requestTypeId ? String(input.requestTypeId) : null,
    issueTypeId: input.issueTypeId ? String(input.issueTypeId) : null,
    protocols,
  };
  await setValue(KEY, clean);
  return clean;
}
