# Calibration Workflow

Calibration derives a scale from a line the operator picks in Canvas and a
known real-world length. Canvas performs the calculation; the host application
collects input, displays the candidate, and applies it only after review.

## Use this in a POC

Start with `examples/vanilla-typescript/03-measurement-calibration/`. Preserve
the request ID and document-file checks when adapting the UI; calibration is a
multi-step event-driven workflow. The wrapper contract is supported by
`MEAS-001`, the document lifecycle by `DOC-001`, and the demonstrated flow by
`EXAMPLE-003` in [`SOURCES.md`](../../../SOURCES.md).

The workflow below describes the intended safe integration. The current
example has the implementation gaps listed in
[Current example limitations](#current-example-limitations); do not copy those
gaps into a new POC.

## UI workflow

1. Open a document and wait for `fileReady`.
2. Open the **Calibrate** sidebar card or use **Start Calibration** in the
   ribbon.
3. Choose **Start calibration**.
4. Click two points in the viewer to define a known reference line.
5. Enter the real-world length as metric or imperial.
6. Click **Calculate scale**.
7. Review **Calculated scale** in the same card.
8. Click **Apply scale**.
9. Confirm Canvas selected the candidate in `scalesSnapshot`.

The calculated candidate is visible in the card before application. A
calculation does not save a scale or change the active measurement scale by
itself.

## State model

```text
Idle
  → Picking
  → Entering known length
  → Candidate preview
  → Applying
  → Idle (snapshot confirmed)
```

Only one calibration flow may be active in an iframe. Disable or ignore new
start requests while a request ID is active. Cancellation returns the host UI
to Idle immediately because Canvas sends no cancel acknowledgement.

## Current example limitations

The following are observable in the current
`examples/vanilla-typescript/03-measurement-calibration/src/main.ts` and are
not part of the workflow contract:

| Area | Current behavior | Required behavior for a POC |
| --- | --- | --- |
| `fileReady` handling | The handler falls back to `fileIndex: 0` when the event omits an index. | Keep the active index unset and keep calibration unavailable until a numeric `fileIndex` is received. |
| Opening or failing a document during calibration | The scale reset clears the candidate and measured length but does not cancel or clear `activeCalibrationId`. | Cancel the active request, clear all calibration state, and ignore late events before changing documents or after `fileLoadFailed`. |
| Reference-line completion | `measuredLength` is optional in the event, but the form currently requires it to be non-null before calculating. | Treat it as diagnostic only; advance from a matching `finished` event and allow calculation without a measured-length display value. |

These are implementation follow-ups, not documented Canvas limitations.

## SDK lifecycle

```text
calibration.start({ fileIndex })
  → requestId
  → calibration.on("finished")
  → calibration.calculate({ requestId, fileIndex, ...known length })
  → calibration.on("scaleCalculated") / calculate() result
  → calibration.apply({ requestId, scale: candidate })
  → scalesSnapshot
```

The active document's `fileIndex` is supplied to `start` and `calculate`.
`apply` in SDK 2.0.1 accepts `requestId`, an optional candidate `scale`, and a
timeout; it does not accept `fileIndex`. After applying, compare the returned
snapshot's `fileIndex` where available and require the candidate to be marked
selected.

## Start and reference selection

```ts
const requestId = viewer.measurements.calibration.start({ fileIndex });
```

Store this request ID. A `finished` event advances the form only when:

- `event.isFinished` is true;
- its `requestId` is absent or matches the stored request ID; and
- its `fileIndex` is absent or matches the active document.

`measuredLength` is diagnostic information. Canvas keeps the picked reference
line internally; do not calculate your own scale from browser pixels or send a
converted `measuredLength` back to Canvas.

The current example displays `measuredLength` in Step 2. A new implementation
must not make the display value a prerequisite for `calculate()` because the
SDK event type allows it to be absent.

## Metric calculation

For metric calibration, send the selected real-world unit and the known
positive length:

```ts
const result = await viewer.measurements.calibration.calculate({
  requestId,
  fileIndex,
  measurementSystem: 1,
  metricUnit: "Meter",
  calibrateCorrectionMetricValue: 10,
  dimPrecision: 2,
  timeoutMs: 10_000,
});
```

`measurementSystem: 1` is the calibration command's metric system value. It
is distinct from a saved scale's Canvas `metric: "0"` string. Do not reuse the
saved-scale code in a calibration request.

## Page scope

The SDK permits `pageRanges` and `totalPages` in a calibration calculation,
but the current calibration card deliberately does not expose those inputs.
Do not add or document a calibration page scope as supported by this example
until the UI collects valid ranges and document page count, then passes both
values to `calibration.calculate(...)`. For page-scoped manual scales, use the
Scale workflow's **Advanced options · Page ranges** control instead.

The Canvas result contains a complete `MeasurementScale`; retain it unchanged.
The user-visible unit and rounded label come from Canvas, while `value` and
`preciseValue` preserve the scale calculation.

## Imperial calculation

For imperial calibration, send a positive total of feet plus inches:

```ts
const result = await viewer.measurements.calibration.calculate({
  requestId,
  fileIndex,
  measurementSystem: 2,
  feet: 20,
  inches: 7,
  dimPrecision: 32,
  timeoutMs: 10_000,
});
```

Both values must be finite and non-negative, and at least one must be greater
than zero. Do not supply metric correction fields in the same request.

## Candidate review and apply

The app shows `candidate.label` in the **Calculated scale** panel, changes the
form action to **Apply scale**, and waits for an explicit second click.

```ts
const snapshot = await viewer.measurements.calibration.apply({
  requestId,
  scale: candidate,
  timeoutMs: 10_000,
});
```

Pass the unmodified candidate returned by Canvas. This avoids relying on an
implicit pending candidate and ensures the reviewed result is the one applied.

Apply is successful only if the returned snapshot contains a scale matching
the candidate's `label`, `value`, `preciseValue`, `metric`, and `metricUnit`,
with `isSelected: true`.

## Cancellation and document changes

Cancel with:

```ts
viewer.measurements.calibration.cancel({ requestId });
```

Then clear the stored request ID, reference display, candidate display, and
button state. Clear that same state before opening another document. Ignore a
late `finished` or `scaleCalculated` event that belongs to the cancelled
request or a different file.

In the current example, the explicit cancel action does this reset. Document
opening and `fileLoadFailed` do not yet perform the same cancellation/reset;
see [Current example limitations](#current-example-limitations).

## Diagnostics

Use the footer and console to distinguish the stages:

| Symptom | Likely cause | Recovery |
| --- | --- | --- |
| Reference form never appears | No matching `finished` event. | Confirm the request ID and active file; start a fresh flow. |
| Calculation times out | No candidate emitted. | Validate the real-world length and cancel/restart. |
| Candidate visible but measurements unchanged | Candidate was not applied. | Click **Apply scale** and wait for the confirmed snapshot. |
| Apply rejects or selects the wrong file | A cross-file snapshot was received. | Reopen/select the document, then repeat calibration. |
| Unit display is incorrect after apply | Canvas candidate has unexpected system/unit fields. | Inspect the returned candidate and snapshot; do not rewrite candidate fields locally. |

## Acceptance checklist

- [ ] Document emitted `fileReady`; active `fileIndex` is numeric and was not
  replaced with a fallback value.
- [ ] Exactly one calibration request is active.
- [ ] Picked line produces a matching `finished` event.
- [ ] Metric uses `measurementSystem: 1` and a supported `metricUnit`.
- [ ] Imperial uses `measurementSystem: 2` and a positive feet/inches total.
- [ ] The calculated candidate is visible before apply.
- [ ] Apply sends the unchanged candidate and confirms selected snapshot.
- [ ] Cancel, document opening, and `fileLoadFailed` all cancel/reset the
  active calibration flow and ignore late events.
- [ ] `npm run build` passes.
