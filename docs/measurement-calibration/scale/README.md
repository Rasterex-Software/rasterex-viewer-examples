# Scale Workflow

This page documents the manual-scale experience in the current application.
It covers what the user sees, the shape sent to Canvas, and the snapshot that
confirms a scale is usable for measurements.

## Use this in a POC

Start with `examples/vanilla-typescript/03-measurement-calibration/` and keep
Canvas snapshots as the source of truth for selection. The current unit-code
behavior and snapshot confirmation flow are supported by `MEAS-001`,
`CANVAS-001`, and `EXAMPLE-003` in [`SOURCES.md`](../../../SOURCES.md).

The workflow below is the safe POC contract. Review
[Current example limitations](#current-example-limitations) before copying the
current example's local-cache or UI rendering code.

## UI workflow

1. Open a document and wait for `fileReady`.
2. Select **Add scale** in the left sidebar.
3. Choose **Metric** or **Imperial**.
4. Enter the ratio values and select the real-world unit.
5. Optionally expand **Advanced options · Page ranges** and enter a scope such
   as `1-3, 5`.
6. Submit the form.
7. Wait for Canvas to return the new scale as selected.
8. Use the current-scale dropdown or saved-scales library to change scales.

The UI does not consider a scale saved just because the form submitted. It
keeps the form open if the command fails or Canvas does not confirm the scale
within the configured timeout.

## SDK lifecycle

```text
fileReady { fileIndex }
  → scale.request({ fileIndex })
  → scalesSnapshot

manual form validation
  → scale.add({ fileIndex, scale })
  → scale.get({ fileIndex })
  → matching selected scalesSnapshot
```

`fileIndex` belongs to the currently open file only. Refresh it every time a
document emits `fileReady`; do not persist it as an application ID.

## Current example limitations

The following are observable in
`examples/vanilla-typescript/03-measurement-calibration/src/main.ts` and are
not part of the scale workflow contract:

| Area | Current behavior | Required behavior for a POC |
| --- | --- | --- |
| `fileReady` handling | The handler substitutes `0` when the event omits `fileIndex`. | Leave the active index unset and keep scale actions unavailable until a numeric index is received. |
| Local custom-scale cache | The persisted type makes `preciseValue` optional and cached values are not revalidated before display or selection. | Require a finite positive `preciseValue` and validate all fields before a cached scale is rendered or sent to Canvas. |
| Snapshot-driven persistence | The snapshot handler persists a pending scale when it merely matches, without requiring `isSelected`. | Persist/update local UI only after a full matching scale is selected in the snapshot. |
| Selection confirmation | Existing-scale selection confirms only matching `label` plus `isSelected`. | Confirm `label`, `value`, `preciseValue`, `metric`, and `metricUnit`, plus `isSelected: true`. |
| Rendering snapshot data | Labels and source text are interpolated with `innerHTML`. | Treat Canvas and persisted metadata as untrusted; render it with DOM nodes and `textContent`. |

These are implementation follow-ups, not documented Canvas limitations.

## Required scale fields

Every manually created scale must include:

```ts
type ManualScale = {
  label: string;
  value: string;
  preciseValue: number;
  metric: "0" | "1";
  metricUnit: string;
  dimPrecision: number;
  isSelected: true;
  source: "manual";
};
```

| Field | Meaning |
| --- | --- |
| `label` | Human-readable name shown in the dropdown and saved-scale library. |
| `value` | Ratio string, normally `1:<preciseValue>`. |
| `preciseValue` | Exact real-to-page multiplier; never omit it for custom scales. |
| `metric` | Canvas system string: `"0"` metric, `"1"` imperial. |
| `metricUnit` | Exact Canvas unit label used for measurement display. |
| `dimPrecision` | Number of decimal places for metric or fraction precision for imperial. |
| `isSelected` | `true` makes the new scale active. |

The installed SDK accepts numbers and other legacy values for `metric`, but
the current Canvas scale manager compares the string values `"0"` and `"1"`
when applying the display unit. Use the strings in this example.

## Page ranges

By default a manual scale applies globally (`isGlobal: true`). Expand
**Advanced options · Page ranges** to scope it to selected document pages.
Enter comma-separated, 1-based inclusive ranges:

```text
1-3, 5, 8-10
```

The application validates each range and sends:

```ts
{
  pageRanges: [[1, 3], [5, 5], [8, 10]],
  isGlobal: false
}
```

Blank input omits `pageRanges` and sends `isGlobal: true`. Ranges are not
currently bounded by a known page count in the manual form, so operators must
enter pages that exist in the open document.

## Metric scale

Metric scales use one unit selector because this is a simple same-unit ratio.
For a `1:50` scale in meters:

```text
Drawing value:     1
Real-world value: 50
Unit:              Meter

preciseValue = 50 / 1 = 50
```

Payload:

```ts
{
  label: "1:50",
  value: "1:50",
  preciseValue: 50,
  metric: "0",
  metricUnit: "Meter",
  dimPrecision: 2,
  isSelected: true,
  source: "manual"
}
```

Supported metric display units in the current UI are `Millimeter`,
`Centimeter`, `Meter`, and `Kilometer`. The active Canvas bundle also supports
`Decimeter`.

Do not model a simple scale with separate page-unit and real-world-unit
dropdowns. That introduces a mixed-unit conversion workflow which is not part
of this example's intended UX.

## Imperial scale

Imperial scales collect a page-inch fraction and a real-world value/unit.

```text
page inches = numerator / denominator
real inches = real value converted to inches
preciseValue = real inches / page inches
```

For example, `1/8" = 1'` has:

```text
page inches = 1 / 8
real inches = 12
preciseValue = 12 / (1 / 8) = 96
```

The current example sends `metric: "1"`, the selected imperial unit, and the
exact `preciseValue`. The SDK also permits optional
`imperialNumerator` / `imperialDenominator` fields, but the current example
does not send them; do not describe them as required for this workflow without
runtime verification.

## Scale selection and cached scales

The app keeps a local list of manually created scales for UI continuity. Canvas
is still the source of truth for the selected scale.

When the operator selects an item:

1. The app copies the full stored object, including `preciseValue`.
2. It derives the Canvas string system code from the unit.
3. It sends `scale.add({ fileIndex, scale: { ...scale, isSelected: true } })`.
4. It calls `scale.get({ fileIndex })`.
5. It updates the UI only after the returned snapshot contains the same
   `label`, `value`, `preciseValue`, `metric`, and `metricUnit` with
   `isSelected: true`.

This normalization repairs scales created by older revisions that stored a
numeric metric code. It does not modify a scale's ratio or unit.

## Unit behavior and common issue

Canvas needs both the correct unit and the correct system code to display a
measurement correctly. The following payload is correct for meter output:

```ts
{ metric: "0", metricUnit: "Meter", preciseValue: 50 }
```

If a scale appears selected but new measurements still display `mm`, inspect
the `[Scale]` console object. The usual cause is a numeric `metric: 0` or
`metric: 1`, which Canvas may persist but not use when calling its metric-unit
formatter. Reselect the scale after refreshing the application; the selection
flow normalizes its code to a string.

## Confirmation and diagnostics

The application logs these stages in the footer and browser console:

```text
[Scale] Manual scale validated.
[Scale] Sending addScale.
[Scale] Waiting for post-add scale snapshot.
[Scale] Received post-add scale snapshot.
```

The final snapshot must include a scale matching `label`, `value`,
`preciseValue`, `metric`, and `metricUnit`, with `isSelected: true`. A mismatch
is an error: do not proceed as though the scale has been applied.

The current example follows this full comparison after adding a new scale, but
not when selecting a cached scale; see
[Current example limitations](#current-example-limitations).

## Test matrix

| Test | Expected result |
| --- | --- |
| Add `1:50` Meter | Snapshot contains selected `metric: "0"`, `metricUnit: "Meter"`, `preciseValue: 50`. |
| Add `1:100` Centimeter | New measurements display centimeters. |
| Add `1:1000` Kilometer | New measurements display kilometers. |
| Select a previously saved metric scale | A full matching selected snapshot is confirmed and output follows its `metricUnit`. |
| Add `1/8" = 1'` | Snapshot contains `metric: "1"` and precise value `96`. |
| Invalid zero/negative form value | No SDK command is sent; form reports validation error. |
| Cached scale without a valid `preciseValue` | It is rejected before rendering or sending an SDK command. |

Run `npm run build` after changing the UI or scale logic.
