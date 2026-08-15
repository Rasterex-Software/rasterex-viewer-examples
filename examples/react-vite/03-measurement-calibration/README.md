# Example 03: Measurement Calibration & Scales (React)

A React 19 implementation of the verified measurement, manual-scale, and
interactive-calibration workflow using `@rasterex/viewer` 2.0.1.

## What this example demonstrates

- Waits for `fileReady` and scopes scale/calibration commands to its numeric
  `fileIndex`. A resolved `documents.open()` result also activates the same
  controls from its verified `fileReady` payload, so a late UI subscription
  cannot leave the workspace stuck in its loading state.
- Creates manual metric or imperial scales with an exact `preciseValue` and
  Canvas system strings (`"0"` metric, `"1"` imperial).
- Confirms a selected scale from `scalesSnapshot` after adding or selecting it.
- Runs calibration as two distinct user actions: calculate a candidate, then
  review and apply it.
- Filters calibration events by request ID and file index, and cancels an
  active flow when the document changes.
- Lets the Canvas iframe fill its real viewport without CSS transforms, which
  keeps pointer coordinates aligned with the visible drawing surface.

## Workflow references

- [Measurement](../../../docs/measurement-calibration/measurement/README.md)
- [Manual scale](../../../docs/measurement-calibration/scale/README.md)
- [Calibration](../../../docs/measurement-calibration/calibration/README.md)
- [Troubleshooting](../../../docs/measurement-calibration/troubleshooting/README.md)
- [Sources and verification](../../../SOURCES.md)

The documentation describes the Canvas bundle currently used by these
examples. Check the workflow status and `SOURCES.md` before applying it to a
different SDK or Canvas version.

## Run

```bash
npm install
npm run dev
```

For a production check:

```bash
npm run build
```
