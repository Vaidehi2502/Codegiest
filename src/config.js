// Static configuration for the Supply Board.
//
// Everything here is SYNTHETIC demo data. The app is deliberately limited to
// three sites and four critical items (see the project scope); add more only
// once the end-to-end flow (log -> project -> JSM request -> Rovo) works.

/** Field sites. `id` is used in storage keys, so keep it short and stable. */
export const SITES = [
  { id: 'SITE-A', name: 'Riverside Clinic', location: 'North district' },
  { id: 'SITE-B', name: 'Hilltop Field Hospital', location: 'East ridge' },
  { id: 'SITE-C', name: 'Lakeside Health Post', location: 'South shore' },
];

/**
 * Critical items. `criticalHours` / `warningHours` are per-item cutoffs for
 * the run-out projection. They default to the plan's placeholders (12h / 48h)
 * and are meant to be tuned against the seed data.
 */
export const ITEMS = [
  { id: 'oxygen', name: 'Oxygen cylinders', unit: 'cylinders', criticalHours: 12, warningHours: 48 },
  { id: 'iv-fluids', name: 'IV fluids (1L)', unit: 'bags', criticalHours: 12, warningHours: 48 },
  { id: 'amoxicillin', name: 'Amoxicillin 500mg', unit: 'packs', criticalHours: 12, warningHours: 48 },
  { id: 'gloves', name: 'Surgical gloves', unit: 'boxes', criticalHours: 12, warningHours: 48 },
];

export const siteById = (id) => SITES.find((s) => s.id === id);
export const itemById = (id) => ITEMS.find((i) => i.id === id);

/** Cutoffs object in the shape the engine expects. */
export const cutoffsFor = (item) => ({
  criticalHours: item.criticalHours,
  warningHours: item.warningHours,
});
