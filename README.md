# Supply Board

**Field staff log stock counts for three sites. The app projects when each critical item will run out, opens a Jira Service Management resupply request before that happens, and exposes stock status to Rovo agents.**

Built on Atlassian Forge for the *Apps for Specialized Industries* category (field medicine logistics).

> **All data is synthetic.** Supply Board tracks supply logistics only. It holds no clinical, patient-level, or diagnostic data.

---

## What it does

| | |
|---|---|
| **Log counts** | A Jira global page, **Apps → Supply Board**, with a form to log a stock count for any site and item. |
| **Project run-out** | For each site and item, the app estimates the hours until stock runs out from the last 7 days of counts. |
| **Flag risk** | Each item is **Critical** (under 12 h), **Warning** (under 48 h), **OK**, or **No data**. The table is sorted worst first. |
| **Open resupply requests** | When an item goes critical, the app opens a JSM *Resupply request* with the site, item, last count, projection, quantity needed, priority, and handling-protocol link. There is at most one open request per site and item. |
| **Teamwork Graph** | Each new request also writes a *resupply brief* document to the Teamwork Graph, linked to the request's work item. |
| **Rovo** | A **Supply Board** agent with a `supply-stock-status` skill answers questions like *"Which sites are at risk in the next 24 hours?"* |
| **Checks** | The check runs hourly from a scheduled trigger. You can also run it on demand with **Run check now**. |

The sites, items, and seed data are fixed so the demo is repeatable:

- **Sites:** Riverside Clinic (SITE-A), Hilltop Field Hospital (SITE-B), Lakeside Health Post (SITE-C)
- **Items:** oxygen cylinders, IV fluids (1L), amoxicillin 500mg, surgical gloves
- **Seed:** 14 days of daily counts. SITE-B oxygen trends to **critical** (about 8 h left) and SITE-C IV fluids to **warning** (about 43 h left). The other 10 pairs stay OK.

---

## How it works

```
                ┌──────────────────────── Forge app ─────────────────────────┐
 Jira user ───▶ │  Supply Board page (UI Kit)  ──invoke──▶  resolvers        │
                │                                              │             │
 hourly ──────▶ │  scheduledTrigger ─────────────────────────▶ │             │
                │                                              ▼             │
 Rovo chat ───▶ │  rovo:agent → rovo:skill → actions ──▶  service layer      │
                │                                         │    │     │       │
                │        engine / board / check (pure) ◀──┘    │     │       │
                │                                              ▼     ▼       │
                │                              Forge KVS   JSM API  Teamwork │
                │                                                     Graph  │
                └────────────────────────────────────────────────────────────┘
```

The UI, the scheduled trigger, and the Rovo actions all call the **same service functions**, so the agent and the board always report the same numbers.

### Run-out projection (`src/engine.js`)

1. **Average daily usage.** Take all counts from the last 7 days, plus the last count before the window. Add up the *drops* between consecutive counts, prorating a drop that crosses the window start. A rise is a delivery, so that interval is skipped rather than counted as negative usage. Divide by the days covered.
2. **Estimated count now.** Take the latest count and subtract usage since it was logged.
3. **Hours to run-out** = estimated count ÷ (daily usage ÷ 24).
4. **Status:** critical below 12 h, warning below 48 h, otherwise OK. Cutoffs are set per item in `src/config.js`.
5. **Quantity needed:** 7 days of usage minus current stock. **Priority:** Highest under 6 h, High under 12 h, otherwise Medium.

### Resupply requests (`src/check.js`, `src/jsm.js`)

- Only **critical** rows open requests. The request key is stored under `request:{site}:{item}`.
- While that request is open, later checks skip it. Once its status category is *Done*, or the issue is deleted, the next breach opens a new request.
- The request key is saved **before** the Teamwork Graph write. A graph failure therefore can never cause a duplicate request.
- The app reads the request type's configured fields and sends only those. If the type has no *Description* field, the details go into an **internal comment** instead.
- **Run check now** acts as the clicking user. The hourly trigger acts as the app. If JSM refuses the app identity, the trigger falls back to creating a plain Jira issue in the service project and reports that it did so.

### Storage (Forge KVS)

| Key | Value |
|---|---|
| `count:{site}:{item}:{ts}` | One stock-count snapshot. |
| `latest:{site}:{item}` | Newest snapshot. `kvs.get` is strongly consistent, so a new count shows up immediately even if prefix queries lag. |
| `request:{site}:{item}` | Open JSM request: key, URL, and Teamwork Graph result. |
| `settings` | Service desk, request type, and protocol page per item. |
| `meta:lastCheck` | Summary of the most recent check. |
| `twg:connection` | Teamwork Graph connection ID. |

### Teamwork Graph: what is and isn't written

Forge apps write to the Teamwork Graph through a `graph:connector`, which only accepts Atlassian's predefined object types. There is no *site* or *inventory item* type, so:

- **Written:** one `atlassian:document` per resupply request, named *"Resupply brief: {item} at {site} ({request key})"*. It is associated with the JSM work item (`issueIdOrKeys`), labelled with the site, item, and priority, and links to the item's handling-protocol page.
- **Not written:** sites and items as graph entities. They stay in Forge storage and appear on the board and in the request text.
- A Jira admin has to enable the connector under **Connected apps** before anything is written. Until then the board shows *"Teamwork Graph: not connected"* and checks skip the graph step.

### Rovo

- **Agent:** *Supply Board*, with conversation starters.
- **Skill:** `skills/supply-stock-status/SKILL.md` tells the agent which action to call and how to phrase answers. It uses tool results only and never gives clinical advice.
- **Actions** (read-only, `GET`):
  - `get_stock_status(site?)` returns counts, usage, hours to run-out, status, and open request, for one site or all sites. `site` accepts an ID such as `SITE-B`, `b`, or part of a name such as `Hilltop`.
  - `list_at_risk_sites(hours)` returns the sites with items projected to run out within `hours`, grouped by site.

---

## Setup

### Prerequisites

- Node.js **22.23.4+**, **24.22.1+**, or **26.12.1+** (Forge CLI requirement)
- Forge CLI: `npm install -g @forge/cli`, then `forge login` with a [Forge CLI scoped token](https://go.atlassian.com/forge-cli-api-token)
- An Atlassian Cloud site with **Jira**, **Jira Service Management**, and **Rovo**. A free [developer site](https://go.atlassian.com/cloud-dev) works.

### Deploy and install

```bash
git clone https://github.com/Vaidehi2502/Codegiest.git
cd Codegiest
npm install
forge register          # creates your own app ID (replaces app.id in manifest.yml)
forge deploy -e development
forge install -e development --site <your-site>.atlassian.net --product jira
```

### Configure JSM

1. In a JSM service project, create a request type called **Resupply request**. *Summary* is required. *Description* and *Priority* are optional; the app uses them if they are present.
2. Optionally, create a Confluence page with the handling protocol for each item.
3. In Jira, open **Apps → Supply Board → Settings** (Jira admins only). Choose the service desk and request type, paste the protocol page links, and click **Save settings**.

### Connect the Teamwork Graph (optional)

Enable the **Supply Board** connector under **Connected apps** in your site's admin settings. The Board tab then shows *"Teamwork Graph: connected"*.

### Load demo data and try it

1. **Board → Load demo data** (or **Reset demo data**). This writes 14 days of synthetic counts.
2. Confirm that SITE-B oxygen is **Critical** and SITE-C IV fluids is **Warning**.
3. Click **Run check now**. One resupply request opens for SITE-B oxygen, and the *Resupply request* column links to it.
4. Click **Run check now** again. The result says the request is still open and no duplicate was opened.
5. In Rovo chat, pick the **Supply Board** agent and ask *"Which sites are at risk of running out in the next 24 hours?"*. The expected answer is Hilltop Field Hospital (SITE-B), oxygen.

**Reset demo data** clears counts and the app's record of open requests. It does not touch JSM tickets, so resolve or delete those in JSM.

---

## Development

```bash
npm test          # node:test unit tests (engine, board, seed, de-duplication, payloads)
npx eslint src
forge lint
forge deploy -e development
forge logs -e development   # server-side logs
```

The engine, board, seed, check, and payload modules have no Forge imports, so they are tested directly with `node:test`. The tests pin the demo scenario (one critical pair, one warning pair) and the JSM de-duplication rule: one breach opens exactly one request, and a resolved request allows a new one.

### Project layout

```
manifest.yml               Modules: global page, scheduled trigger, Rovo agent/skill/actions, graph connector
src/
  config.js                Sites, items, per-item cutoffs
  engine.js                Usage average, projection, status, quantity, priority (pure)
  board.js                 Builds the board rows, at-risk filter, summary (pure)
  seed.js                  Deterministic 14-day synthetic data (pure)
  check.js                 Breach → request de-duplication rules (pure, dependencies injected)
  payloads.js              JSM request fields and Teamwork Graph document builders (pure)
  keys.js                  Storage key builders (pure)
  store.js                 Forge KVS access
  service.js               Combines storage, engine, JSM, and graph; used by UI, trigger, and Rovo
  jsm.js                   JSM REST calls: desks, request types, create, status, admin check
  graph.js                 Teamwork Graph connector: connection lifecycle, publish brief
  settings.js              Admin settings
  rovo.js                  Rovo action handlers
  resolvers/index.js       UI resolvers
  frontend/index.jsx       Supply Board UI (UI Kit)
  index.js                 Function entry points
skills/supply-stock-status/SKILL.md   Rovo skill instructions
static/icons/              Connector icons
test/                      Unit tests
```

### Permissions

| Scope | Why |
|---|---|
| `storage:app` | Counts, settings, request records |
| `read:servicedesk-request`, `write:servicedesk-request` | List desks and request types, create requests, add internal comments |
| `read:jira-work`, `write:jira-work` | Request status for de-duplication, admin check, fallback issue creation |
| `read:object:jira`, `write:object:jira`, `delete:object:jira` | Teamwork Graph connector writes |

---

## Limitations

- **Synthetic data, fixed scope:** three sites and four items, configured in code (`src/config.js`).
- **Teamwork Graph:** only resupply briefs are written. Sites and items are not graph entities (see above).
- **Concurrent checks:** if the hourly trigger and a manual check run at the same moment, two requests could be opened for the same breach. Normal use, and the demo, run one check at a time.
- **Rovo skills** are a Forge Preview feature.

## Out of scope

Clinical, patient-level, or diagnostic features; real ERP or procurement integration; mobile-specific UI; Marketplace listing.
