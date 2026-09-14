# Change Order Management

This example is a customer-style integration workflow, not another standalone
viewer, comparison, or takeoff demonstration.

It shows how a construction-management product can connect its own records to
Rasterex Canvas to turn a measured drawing revision into a costed change order:

```text
Estimate line → drawing revision → compare → measure → approve delta → change order
```

The host owns the project, estimate line, unit rate, revision metadata and
approval state. Rasterex owns the drawing comparison, measurement tools,
markup events and visual evidence. The Canvas markup GUID is stored as the
link on the resulting change order.

```bash
npm install
npm run dev
npm run build
```

## Shape of the example

The shell is a small CMS/CMMS-style app — a fixed sidebar (Dashboard,
Projects, Drawings, Change orders, Reports, Settings) with real hash-based
routing — built so that Rasterex reads as one module inside a platform that
already has everything else, not as the whole screen:

- **Dashboard** — live stats and recent activity, derived from the same state
  as every other page.
- **Projects** — one project is wired end-to-end; the others are shown
  disabled to represent a real portfolio without pretending they work.
- **Drawings** — the register. Only "Mechanical scope" opens the workflow.
- **Workflow** (reached from Drawings) — the actual Rasterex integration:
  link an estimate line, choose and open a revision, compare, confirm scale,
  measure, and submit a variation.
- **Change orders** — populated only by submitting a variation from the
  workflow. Nothing here is seeded or fake.
- **Reports** — aggregates straight from the change orders array.
- **Settings** — live connection status and a working retry action.

Two things to preserve when editing this example:

1. **The Rasterex viewer mounts lazily.** `viewer.mount()`/`viewer.ready()`
   only run the first time the workflow page is actually navigated to, not
   eagerly on load. Every other page keeps that page's `.page` element out of
   layout via `display:none`-equivalent hiding; if the viewer connected while
   its container was hidden, the Canvas app would initialize against a
   zero-size element and never recover once shown — exactly the failure mode
   `CLAUDE.md` §2.1 warns about. Do not move the `mount()`/`ready()` call
   back to eager/unconditional boot.
2. **A submitted variation is the only source of truth for Change orders,
   Reports and the Dashboard.** All three render from the same in-memory
   `changeOrders` array; there is no separate mock data path for any of them.
   Submitting a second measurement on the same drawing re-arms the flow
   (rather than locking after one submission) so a single drawing can raise
   more than one change order in a session.

State is in-memory only and resets on reload — a real host would persist
change orders server-side.

The example departs from the dark-slate palette in the repository
`CLAUDE.md` §3.2 on purpose: the host platform is light so that the dark
Canvas viewport inside the workflow page reads unambiguously as a
third-party embed, not part of the host's own UI. Everything else in §3 —
explicit viewport dimensions, a loading spinner, a workspace/navigation
shell — is followed.

See `CLAUDE.md` at the repo root (issues 001 and 002) for two protocol
nuances discovered while building this: scale confirmation requires an
explicit `preciseValue` and numeric `metric` field, and the unit Canvas
reports a measurement in cannot be assumed to match the unit last requested
when the scale was confirmed — this example only auto-fills the approved
quantity delta when it can convert the reported unit with confidence.

This is intentionally one vertical slice of an embedded construction
workflow. It does not attempt to implement estimating, accounting,
procurement or approvals; those remain host-system responsibilities.
