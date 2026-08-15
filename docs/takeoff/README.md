# Takeoff Workflow

## Status: Research guide built on verified measurement prerequisites

This guide uses the runnable
`examples/vanilla-typescript/03-measurement-calibration/` example as the
starting point for a takeoff POC. That example verifies document readiness,
manual scale selection, calibration, and the Distance, Area, and Path tools.
It does **not** verify a Rasterex takeoff, measurement-history, snapping, or
extraction API.

Read the [measurement workflow](../measurement-calibration/measurement/README.md),
[scale workflow](../measurement-calibration/scale/README.md), and
[calibration workflow](../measurement-calibration/calibration/README.md)
before building the takeoff layer. Their evidence is recorded in
[`SOURCES.md`](../../SOURCES.md) as `DOC-001`, `MEAS-001`, `CANVAS-001`, and
`EXAMPLE-003`.

## What a takeoff POC can rely on today

The following foundation is verified for the current `03` example:

```text
viewer mounted and ready
  → documents.on("fileReady") provides active fileIndex
  → request/read a scale snapshot for that file
  → confirm one selected scale
  → activate Distance, Area, or Path
  → operator creates a measurement in Canvas
```

Do not enable a quantity workflow before the selected scale is confirmed.
`fileIndex` is transient: it scopes the current document session and must not
be used as a durable takeoff identifier.

## POC workflow

1. Start from the `03-measurement-calibration` layout and preserve its viewer
   lifecycle: non-zero container, `mount()`, `ready()`, then document open.
2. Wait for a numeric `fileReady.fileIndex`; do not use a fallback index.
3. Require either a selected manual scale or an applied calibration candidate.
   Confirm it in `scalesSnapshot` before allowing a takeoff action.
4. Activate the appropriate verified tool:

   | Takeoff intent | Existing `03` tool |
   | --- | --- |
   | Linear quantity | `MEASURE_LENGTH` |
   | Surface quantity | `MEASURE_AREA` |
   | Run, route, or perimeter quantity | `MEASURE_PATH` |

5. Capture a quantity only through a separately verified Rasterex event,
   response, or supported export. Do not scrape the Canvas iframe, estimate
   from browser pixels, or infer a completed measurement from tool activation.
6. Show the operator the measurement source, selected scale, unit, document
   context, and any quantity formula before committing a takeoff record.
7. Keep application-owned takeoff records separate from Canvas state until a
   supported persistence or extraction contract is verified.

## Safe host-side data boundary

A POC may keep a draft record in application state, but it must label unknown
or unverified values as such. The following is an application model, **not** a
Rasterex SDK payload:

```ts
type TakeoffDraft = {
  id: string;
  documentContext: {
    fileIndex: number; // transient session context, not durable identity
    displayName?: string;
  };
  scale: {
    label: string;
    value: string;
    preciseValue: number;
    metric: string | number;
    metricUnit: string;
  };
  kind: "length" | "area" | "path";
  quantity?: number; // populate only from a verified result contract
  unit?: string; // populate only from a verified result contract
  status: "draft" | "verified";
};
```

Do not persist `fileIndex` as the sole document key. Pair it with a
server-owned document identity or stable application record once that identity
exists in the POC.

## Measurement result boundary

The `03` example activates measurement tools but does not currently capture a
completed measurement value. Therefore:

- Tool activation is not proof that a measurement exists.
- A selected scale is not proof that a quantity was calculated.
- A visible Canvas markup is not an extraction or persistence contract.
- A takeoff record remains `draft` until a verified result provides its value,
  unit, document/page scope, and completion signal.

Before promoting this guide to a verified workflow, add a runnable example
that records the exact SDK export, event or response payload, and result
validation used to create a `verified` record.

## Scale and calibration changes

When the active document, scale, or calibration changes, invalidate drafts
that depend on the previous context. At a minimum:

| Change | Required POC response |
| --- | --- |
| New `fileReady` | Clear or re-scope drafts; request the new file's scale snapshot. |
| `fileLoadFailed` | Disable measurement/takeoff actions and clear active document context. |
| Manual scale selected | Require a matching selected snapshot before new quantities are collected. |
| Calibration candidate calculated | Do not use it yet; it is not active until `apply()` confirms the selected snapshot. |
| Calibration applied | Record the confirmed scale context for subsequent drafts. |

The current `03` example has documented scale and calibration limitations.
Address the [scale limitations](../measurement-calibration/scale/README.md#current-example-limitations)
and [calibration limitations](../measurement-calibration/calibration/README.md#current-example-limitations)
before using it as the basis of a production POC.

## Verification plan

Use this checklist when adding a takeoff-result integration:

- [ ] Viewer is mounted and ready before any domain command.
- [ ] A numeric `fileReady.fileIndex` is present for the active document.
- [ ] `scalesSnapshot` confirms the scale used for the quantity is selected.
- [ ] The selected tool matches the intended quantity type.
- [ ] The result source is a verified SDK API, event, or response—not Canvas
  scraping or browser-pixel calculation.
- [ ] The result records its unit and document/page scope.
- [ ] A scale, calibration, or document change invalidates affected drafts.
- [ ] The new contract, runnable example, and `SOURCES.md` entry are added in
  the same change.
