# Supply Board — Devpost submission draft

supply-board


---

## Project name

Supply Board

## Tagline (elevator pitch)

Never run out of critical supplies again — Supply Board projects run-out time for field medical sites and opens the resupply request *before* the shelf is empty, right inside Jira.

## Inspiration

Field clinics and mobile health posts don't run out of supplies because nobody is watching — they run out because watching is *manual*. Someone eyeballs a shelf, guesses how long it'll last, and raises a request when it's often already too late. The data to see it coming (how fast each item is actually being used) already exists; it just isn't turned into a decision.

We wanted a tool that lives where the work already happens — Jira — and closes the loop automatically: **measure usage → project the run-out → raise the resupply request → brief the responder**, with no one having to remember to check.

## What it does

Supply Board tracks critical supplies across three field sites and four high-stakes items (oxygen, IV fluids, amoxicillin, surgical gloves), and turns raw stock counts into action:

- **Projects run-out time.** From the trailing 7 days of counts it computes average daily use, then projects hours-to-empty for every site × item. Counts decay with time since the last log, so a stale count never looks safer than it is.
- **Flags risk at a glance.** Each item is **Critical** (< 12h to run-out), **Warning** (< 48h), or **OK**, shown as a live board in a Jira global page.
- **Opens resupply requests automatically.** An hourly check (and an on-demand button) opens a **Jira Service Management** resupply request for anything critical — with the site, item, quantity needed, and a link to the item's handling protocol. It never opens a duplicate while a request is still open.
- **Briefs the responder via Teamwork Graph.** Each new request also publishes a *resupply brief* document into the **Atlassian Teamwork Graph**, linked to the JSM work item, so the context travels with the ticket across Atlassian's surfaces.
- **Answers questions with Rovo.** A **Supply Board** Rovo agent answers natural-language questions like *"Which sites are at risk in the next 24 hours?"* or *"What's the oxygen status at Hilltop?"* using read-only actions over the same data the board shows.

Everything runs on synthetic, deterministic demo data so the whole flow is repeatable in a judging session.

## How we built it

- **Platform:** Atlassian **Forge** (Cloud), **UI Kit** only (`@forge/react`) — no custom UI.
- **Surface:** a Jira **global page** with a Board tab (log counts, run the check, see the table) and an admin **Settings** tab (choose the JSM service desk/request type and per-item protocol pages).
- **Engine:** a small, pure core — usage averaging, run-out projection, status thresholds, quantity-needed and priority — with no Forge dependencies, so it's fully unit-tested (`node --test`, **24 tests**).
- **Automation:** a **scheduled trigger** runs the threshold check hourly; the same service layer backs the UI button, the trigger, and the Rovo actions, so the agent and the board can never disagree.
- **Integrations:**
  - **Jira Service Management** — opens resupply requests via REST, reading the request type's configured fields and sending only those (details fall back to an internal comment if there's no Description field).
  - **Teamwork Graph** — a `graph:connector` publishes one `atlassian:document` resupply brief per request, associated with the JSM work item.
- **Storage:** Forge Key-Value Storage, with a strongly-consistent `latest:` copy of each count so the board updates instantly after a log (KVS queries are only eventually consistent).
- **Quality:** ESLint clean, pure-logic unit tests, and verbose in-code commentary aimed at developers new to Forge.

## Challenges we ran into

- **Teamwork Graph only accepts predefined object types.** There's no "site" or "inventory item" type, so we modelled the output as an `atlassian:document` *resupply brief* associated with the JSM work item, rather than trying to push a custom schema. Sites and items stay in Forge storage.
- **De-duplication across two systems.** We save the request key **before** the Teamwork Graph write, so a graph failure can never cause a second request to open on the next run.
- **JSM app identity.** JSM can refuse to let the app act as itself. The hourly trigger handles this by falling back to a plain Jira issue in the service project and reporting that it did so, instead of silently failing.
- **UI Kit is not React.** Only `@forge/react` components render — and even those have sharp edges (e.g. `Heading` honors `size`, not an `as` prop). We built the whole UI within those constraints and hardened every `invoke()` so a transport failure shows an error instead of an infinite spinner.
- **Connector enablement.** A Forge `graph:connector` isn't connected from the third-party connectors catalog — it's enabled per-site under **Connected apps → the app → Connections → Teamwork Graph connectors → Connect**. Finding and wiring that flow correctly took some digging.

## Accomplishments that we're proud of

- A genuinely **end-to-end** loop that we verified on a live site: *critical detected → JSM request opened → resupply brief published to Teamwork Graph*, all from one check.
- A **pure, tested core** — the risk math is independent of Forge and covered by unit tests, so the projections are trustworthy, not hand-wavy.
- **Three Atlassian surfaces working together** — Jira page, JSM requests, Teamwork Graph, and a Rovo agent — all reading one consistent source of truth.
- Graceful failure everywhere: duplicate-safe requests, JSM fallback, and a UI that degrades to clear messages.

## What we learned

- How to design for the Teamwork Graph's object-type model instead of fighting it.
- The difference between eventual and strong consistency in Forge KVS — and why a `latest:` mirror matters for a responsive UI.
- How Rovo agents, skills, and actions fit together, and how to keep an agent honest by having it read the exact same service layer as the UI.
- How Forge connectors are provisioned and connected by an admin, end to end.

## What's next

- **Real inventory types** in the graph if/when custom object types become available, so sites and items are first-class graph entities.
- **Per-item, per-site thresholds** tuned from history instead of fixed 12h/48h cutoffs.
- **Confluence handling protocols** wired through so every brief links to live runbooks.
- **More sites and items**, now that the single end-to-end flow is proven.
- **Smarter quantities** — order enough to reach a target days-of-cover, not just clear the breach.

## Built with

`atlassian-forge` · `forge-ui-kit` · `@forge/react` · `jira` · `jira-service-management` · `atlassian-teamwork-graph` · `atlassian-rovo` · `javascript` · `node` · `forge-kvs`

## Try it out

- **Repository:** https://github.com/Vaidehi2502/Codegiest
- **Demo video:** **[fill in: link]**
- **Live app:** Forge development app installed on a Jira site (not a public URL) — https://developer.atlassian.com/console/install/6ef31212-87c2-4d47-a6a9-e1b620deeacb?signature=AYABeFLCQcUj2oRpb5JQw6Ewj10AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBVqEIVraB%2BPAUzb0i5D3x0wAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDNkEAfABQeSTQZqR3QIBEIA7Sg75AA6fNQDR0K8jpNDrGGwkFWc0EYEK%2Ft1vnLy1R7JIZprao9On0W7SVfbYoZRx8Sxj7GBayceC1icAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGPluEMs%2FN%2F8xsjnGQannc0AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMDN8kmII6iEHs%2F55AAgEQgDsGnS6Ie5g4dGIMmOo5WmG43ApAtP1GZOwWuNPfx3M34afXhYEzrI%2FXBSb3bL3yNeU4sKPSkGPth5u%2BVgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAWc86Remlh7yjcKMAaTZPbkAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxjMbiofCbZkuwHMnQCARCAO3WoOF7cDDQlrYUJaHjXgaCwGio%2Fs82FuXGuYr8YZbhDFYvT1MPPhKFAqKxVGxhWeMAa6rJdn5ubfr1%2FAgAAAAAMAAAQAAAAAAAAAAAAAAAAANsMwUkjZhGKi1dHtPFGAIf%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLLmDf1On6FvFNCnIgxADX2Vn6Lc7sA3VHYA9Y9YyvxbFWzwIoewXB0A5ztqfbuMjXmxNXDfOEOVZn6P79dZul0U%2BA%3D&product=jira

---

### Submission checklist (not part of the Devpost copy)

- [ ] Confirm hackathon name/edition and category
- [ ] Record and link the demo video (suggested flow: **Reset demo data → Run check now → open SR request → show brief in Teamwork Graph → ask the Rovo agent a question**)
- [ ] Fill in team name / members
- [ ] Add screenshots (board with Critical/Warning, the opened JSM request, the check-result "brief added to Teamwork Graph" message, the Rovo agent answering)
- [ ] Double-check "Built with" tags match Devpost's tag list
