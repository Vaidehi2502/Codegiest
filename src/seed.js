// Synthetic seed data: 14 days of daily stock counts for every site x item.
//
// The data is deterministic (a fixed pseudo-random seed), so every demo run
// looks the same. Two pairs are scripted to make the demo interesting:
//   SITE-B / oxygen     usage climbs and no delivery arrives -> CRITICAL
//   SITE-C / iv-fluids  heavy usage, delivery is late        -> WARNING
// Every other pair gets restocked whenever it runs low, so it stays OK.

import { SITES, ITEMS } from './config.js';
import { DAY_MS } from './engine.js';

export const SEED_DAYS = 14;

// Typical daily usage per item at a mid-sized site (synthetic).
const BASE_USAGE = { oxygen: 6, 'iv-fluids': 18, amoxicillin: 9, gloves: 4 };
// Site size multiplier.
const SITE_SCALE = { 'SITE-A': 1.0, 'SITE-B': 1.4, 'SITE-C': 0.8 };

// Tiny deterministic PRNG (mulberry32) so the seed never changes between runs.
function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Scripted usage curves for the two demo pairs. The starting count is worked
 * backwards from `final`, so the series is a smooth decline with no
 * accidental "delivery" (a rise) that the engine would skip.
 */
const SCRIPTED = {
  // Usage climbs to ~10/day, 4 left -> roughly 8-10 hours: CRITICAL.
  'SITE-B:oxygen': { usage: (d) => 5 + d * 0.4, final: 4 },
  // Steady 14/day, 26 left -> roughly 40 hours: WARNING.
  'SITE-C:iv-fluids': { usage: () => 14, final: 26 },
};

const scriptedStart = (script) => {
  let total = script.final;
  for (let d = 1; d <= SEED_DAYS; d++) total += Math.round(script.usage(d));
  return total;
};

/**
 * Generate the snapshots. The last one for each pair is logged `lastLogAgoMs`
 * before `now`, so the projection reflects a realistic "logged this morning".
 * @returns {Array<{site, item, count, ts}>}
 */
export function generateSeed(now = Date.now(), lastLogAgoMs = 2 * 60 * 60 * 1000) {
  const rand = prng(20261220);
  const out = [];
  const end = now - lastLogAgoMs;

  for (const site of SITES) {
    for (const item of ITEMS) {
      const key = `${site.id}:${item.id}`;
      const script = SCRIPTED[key];
      const daily = BASE_USAGE[item.id] * SITE_SCALE[site.id];
      const reorderAt = daily * 3; // restock when under ~3 days of stock
      const restockTo = Math.round(daily * 12);
      let count = script ? scriptedStart(script) : Math.round(daily * (8 + rand() * 4));

      for (let d = 0; d <= SEED_DAYS; d++) {
        const ts = end - (SEED_DAYS - d) * DAY_MS;
        if (d > 0) {
          if (script) {
            count -= Math.round(script.usage(d));
          } else {
            // Noisy usage: +/- 30% around the daily average.
            count = Math.max(0, count - Math.round(daily * (0.7 + rand() * 0.6)));
            if (count < reorderAt) count = restockTo; // delivery arrived
          }
        }
        out.push({ site: site.id, item: item.id, count, ts });
      }
    }
  }
  return out;
}
