# Measurement Workflow

This document describes the current working measurement experience in this
example: the UI the operator uses, the SDK commands behind it, and the
confirmation signals that make each state reliable.

## Use this in a POC

Start with `examples/vanilla-typescript/03-measurement-calibration/`. Keep the
document lifecycle and `fileReady` gate intact before adding measurement UI.
This workflow is supported by `DOC-001`, `MEAS-001`, and `EXAMPLE-003` in
[`SOURCES.md`](../../../SOURCES.md).

## Operator experience

The screen follows a desktop review-workspace layout:

1. The header opens a document by URL.
2. The ribbon activates Distance, Area, or Path measurement tools.
3. The sidebar creates/selects a scale or starts calibration.
4. The central viewport hosts the Rasterex Canvas iframe.
5. The footer and browser console report lifecycle and scale diagnostics.

Measurement tools remain meaningful only after Canvas has confirmed a selected
scale. The current scale dropdown and saved-scale library are both rendered
from Canvas snapshots.

## Document-to-measurement lifecycle

```text
Open document
  → documents.open(...)
  → fileReady { fileIndex }
  → scale.request({ fileIndex })
  → scalesSnapshot
  → enable scale selection and measurement tools
```

`fileReady` supplies the active file's transient index. Do not use `fileInfo`,
`fileTabs`, or progress messages as readiness signals. On `fileLoadFailed`,
clear the active index and do not send measurement, scale, or calibration
commands for that document.

## Manual metric scale

The manual metric builder intentionally has one unit selector. It represents a
same-unit ratio, such as:

```text
Drawing value:     1
Real-world value: 50
Unit:              Meter

Result: 1 Meter : 50 Meter
```

The app sends this scale shape:

```ts
{
  label: "1:50",
  value: "1:50",
  preciseValue: 50,
  metric: "0",             // Canvas metric system code
  metricUnit: "Meter",
  dimPrecision: 2,
  isSelected: true,
  source: "manual"
}
```

`preciseValue` is the exact real-to-page multiplier. Always include it: it
prevents measurement engines from falling back to invalid calculations. The
current Canvas bundle expects the scale-system strings `"0"` for metric and
`"1"` for imperial; these codes are what make `metricUnit` take effect.

After `scale.add({ fileIndex, scale })`, the application calls
`scale.get({ fileIndex })` and requires the returned snapshot to contain the
scale with `isSelected: true`. It does not claim that the scale saved merely
because `add` was sent.

### Page scope

The manual-scale card defaults to all pages. Its **Advanced options · Page
ranges** field accepts comma-separated, 1-based inclusive entries such as
`1-3, 5`. The application validates the value and sends:

```ts
{ pageRanges: [[1, 3], [5, 5]], isGlobal: false }
```

When the field is blank, it sends `{ isGlobal: true }` and omits
`pageRanges`. This scope control currently applies only to manually created
scales; the calibration card does not expose page ranges yet.

## Manual imperial scale

The imperial builder accepts a page-inch fraction and a real-world length. It
converts the real length to inches and calculates:

```text
preciseValue = real inches / page inches
```

The saved object uses `metric: "1"`, an imperial `metricUnit`, the exact
`preciseValue`, and the fraction metadata used for display.

## Selecting a scale

Selecting any saved scale sends a full copy of it with `isSelected: true`.
Before sending, the application normalizes the system code from its unit:

- `Millimeter`, `Centimeter`, `Decimeter`, `Meter`, `Kilometer` → `"0"`
- `Inch`, `Feet`, `Yard`, `Mile`, `Nautical Miles` → `"1"`

This also repairs older locally cached scales that were saved with numeric
system codes. Selection completes only after Canvas returns a snapshot with
the expected label selected.

## Measurement tools

| Ribbon control | SDK action |
| --- | --- |
| Distance | `viewer.tools.set({ group: "measurement", action: "MEASURE_LENGTH" })` |
| Area | `viewer.tools.set({ group: "measurement", action: "MEASURE_AREA" })` |
| Path | `viewer.tools.set({ group: "measurement", action: "MEASURE_PATH" })` |
| Select | `viewer.tools.clear()` |

When validating units, create or select a scale using each of `Millimeter`,
`Centimeter`, `Meter`, and `Kilometer`, then start a new measurement. The
displayed unit must match the selected scale's `metricUnit`.

## Calibration hand-off

Calibration uses Canvas to calculate the scale rather than reproducing pixel
math in the host. Its complete lifecycle is documented under
`docs/measurement-calibration/calibration/`; follow the rules in `AGENTS.md`:

```text
start → finished → calculate → scaleCalculated → review → apply → scalesSnapshot
```

The existing calibration card shows Canvas's calculated candidate directly
above its action button. The user must explicitly apply it before it becomes
the selected scale.

## Diagnostics and recovery

The footer's latest message and the developer console use a `[Scale]` prefix.
They identify the failing phase:

| Log | Meaning | Response |
| --- | --- | --- |
| `Document ready; requesting scale snapshot` | A file index is available. | Wait for snapshot. |
| `Manual scale validated` | Input values were converted to a payload. | Inspect `metric`, `metricUnit`, and `preciseValue` in the console object. |
| `Sending addScale` | Command was sent. | Wait for confirmation. |
| `Received post-add scale snapshot` | Canvas responded. | Verify label and `isSelected`. |
| `Canvas did not confirm...` | The snapshot did not select the requested scale. | Keep the form open, inspect the snapshot, and retry only after correcting the payload. |

Never diagnose a unit problem from the label alone. Inspect the snapshot's
`metric`, `metricUnit`, and `preciseValue` fields, then verify a newly created
measurement in Canvas.

## Acceptance checklist

- [ ] Viewer mounted and ready before any document command.
- [ ] `fileReady` emitted and its `fileIndex` is used for scale operations.
- [ ] Manual metric scale has one unit selector and exact `preciseValue`.
- [ ] Blank page ranges create a global scale; `1-3, 5` creates
  `[[1, 3], [5, 5]]` page scope.
- [ ] Snapshot confirms the new scale is selected.
- [ ] Meter, Centimeter, and Kilometer display in the selected unit.
- [ ] Distance, Area, and Path tools activate from the ribbon.
- [ ] Calibration candidate is visible before it is applied.
- [ ] `npm run build` passes.
