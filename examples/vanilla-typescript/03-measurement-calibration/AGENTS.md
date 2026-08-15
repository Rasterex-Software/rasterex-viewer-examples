# Contributor Guide

This project is a vanilla-TypeScript Rasterex Viewer example for measurement,
manual scale creation, and interactive calibration. Keep the existing
AutoCAD/Bluebeam-style interface; change behavior without replacing the
application's visual system unless a request explicitly includes a design
change.

## Authority order

1. The installed `@rasterex/viewer` TypeScript declarations and implementation
   in `node_modules` define the SDK wrapper contract.
2. The active Canvas bundle configured by `viewerUrl` defines Canvas-specific
   payload normalization and runtime behavior.
3. The root `docs/measurement-calibration/` workflow pages document the
   verified measurement, scale, and calibration behavior in this example.
4. `docs/measurement-calibration/SCALE_AND_CALIBRATION_REFERENCE.md` is
   background reference only; do not copy a claim from it when it conflicts
   with the first two sources.

Do not guess APIs, event names, field names, or unit codes. The source and
workflow documentation is maintained centrally at
`../../../docs/measurement-calibration/`, with source verification in
`../../../SOURCES.md`.

## Required viewer lifecycle

1. Create the viewer only after the `#rx-viewer` host has non-zero dimensions.
2. Await `viewer.mount()` and `viewer.ready()` before domain commands.
3. Treat `documents.on("fileReady")` as the event that makes document controls
   available. Store its transient `fileIndex` for the active file.
4. On `fileLoadFailed`, clear file-dependent state and keep relevant controls
   disabled.
5. Call `viewer.destroy()` before the page unloads.

## Measurement and scale rules

- A measurement scale is authoritative only after Canvas emits or returns a
  `scalesSnapshot` containing it as selected.
- Custom/manual scales always need `label`, `value`, `preciseValue`, `metric`,
  `metricUnit`, `dimPrecision`, and `isSelected`.
- For the current Canvas bundle, use string system codes: `"0"` for metric and
  `"1"` for imperial. Canvas uses these values to apply `metricUnit`; numeric
  equivalents can save a scale without updating displayed units.
- For a simple metric ratio, use one unit for both values: `1 Meter : 50 Meter`.
  Do not add a second metric-unit input unless a separate mixed-unit workflow
  is explicitly requested.
- Manual scales default to global scope. The existing **Advanced options · Page
  ranges** field accepts comma-separated, 1-based inclusive ranges such as
  `1-3, 5`; send these as `pageRanges: [[1, 3], [5, 5]]` with
  `isGlobal: false`. Leave ranges blank and send `isGlobal: true` for global
  scope. Do not claim that calibration supports this UI until it is implemented.
- Preserve `preciseValue` whenever selecting or reapplying a retrieved scale.
- Keep the UI in sync from `scalesSnapshot`, not from optimistic local state.

## Calibration rules

- Only one calibration flow may be active per viewer.
- Follow `start → finished → calculate → scaleCalculated → apply`.
- Use the returned candidate unmodified for `apply`.
- Correlate calibration events by `requestId` when supplied, and ignore events
  for a different `fileIndex`.
- Show the calculated candidate before applying it. Cancellation is
  fire-and-forget, so restore host UI immediately after sending it.

## UI and diagnostics

- Keep the header, ribbon, sidebar, viewer viewport, loading overlays, and
  footer diagnostic bar intact.
- Keep the mobile sidebar auto-collapse on document opening.
- Do not expose viewer instances on `window`.
- Log document readiness, SDK payloads, snapshots, and failed confirmations in
  the existing footer and developer console. Do not log document contents or
  sensitive user data.

## Verification

Run `npm run build` after TypeScript, HTML, CSS, or documentation-linked code
changes. When a live Canvas interaction changes, verify this sequence manually:

1. Open a document and receive `fileReady`.
2. Add a scale and observe a matching selected `scalesSnapshot`.
3. Measure with Meter, Centimeter, and Kilometer scales; the displayed unit
   must follow the selected `metricUnit`.
4. Complete calibration, review the returned candidate, apply it, and observe
   the selected snapshot.
