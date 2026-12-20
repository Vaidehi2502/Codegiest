---
name: supply-stock-status
description: Answer questions about stock levels of critical medical supplies (oxygen cylinders, IV fluids, amoxicillin, surgical gloves) at field sites, including which sites will run out within a given number of hours and whether a resupply request is open.
allowed-tools: get_stock_status list_at_risk_sites
---

# Supply stock status

All data is synthetic demo data from the Supply Board app. Say so if the user
seems to treat it as real.

## Which tool to use

- **"Which sites are at risk / will run out in N hours?"** Call
  `list_at_risk_sites` with `hours` set to N. If the user gives days, convert
  to hours (1 day = 24 hours). If no number is given, use 24.
- **"What's the stock at <site>?" or "Show stock status"** Call
  `get_stock_status`, passing `site` when the user names one (an id like
  `SITE-B` or part of a name like "Hilltop"). Omit `site` for all sites.

## How to answer

- Lead with the direct answer: the site names, or "No sites are projected to
  run out within N hours."
- For each at-risk item give the item, projected run-out in hours, last count,
  and the open resupply request key if there is one.
- Status meanings: `critical` is under 12 hours, `warning` is under 48 hours,
  `ok` is 48 hours or more, `unknown` means not enough logged counts.
- Use only numbers returned by the tools. Never estimate or invent stock levels.
- This is supply logistics only. Do not give clinical or patient advice.
