// Storage key builders. Kept free of Forge imports so pure modules (and the
// unit tests) can use them. See store.js for the full key layout.

// Timestamps are 13-digit epoch ms, so string order matches time order.
const tsKey = (ts) => String(ts).padStart(13, '0');

export const countKey = (site, item, ts) => `count:${site}:${item}:${tsKey(ts)}`;
export const latestKey = (site, item) => `latest:${site}:${item}`;
export const requestKey = (site, item) => `request:${site}:${item}`;
