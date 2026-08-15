# Troubleshooting

## Status: Verified measurement, scale, and calibration diagnostics

Use this page after following the relevant workflow guide:

- [Measurement](../measurement/README.md)
- [Manual scale](../scale/README.md)
- [Calibration](../calibration/README.md)
- [Takeoff](../../takeoff/README.md)

The verified diagnostics below apply to
`examples/vanilla-typescript/03-measurement-calibration/` and the SDK/Canvas
scope in [`SOURCES.md`](../../../SOURCES.md). They are not a substitute for
checking the installed SDK version and active Canvas bundle.

## Viewer and document lifecycle

| Symptom | Likely cause | Recovery |
| --- | --- | --- |
| Empty or collapsed viewer | The viewer host had zero dimensions when mounted. | Give the host a non-zero width and height, then mount the viewer. |
| Commands reject or do nothing immediately after mounting | The handshake has not completed. | Await `viewer.mount()` and `viewer.ready()` before using domain APIs. |
| Scale or calibration actions target the wrong file | The active `fileIndex` is stale, missing, or guessed. | Wait for a numeric `fileReady.fileIndex`, refresh it for every document, and do not substitute `0`. |
| Controls remain available after a failed open | File-dependent state was not cleared. | Clear the active document context and disable measurement, scale, calibration, and takeoff actions on `fileLoadFailed`. |

## Scale and measurement

| Symptom | Likely cause | Recovery |
| --- | --- | --- |
| Length, area, or path shows `NaN` | A manual scale omitted or corrupted `preciseValue`. | Reject the scale unless `preciseValue` is finite and positive; create or select it again only after a selected snapshot confirms it. |
| Scale appears selected but output remains `mm` | The current Canvas bundle received a numeric saved-scale `metric` code. | For this bundle, use saved-scale strings `"0"` for metric and `"1"` for imperial, then confirm the selected snapshot. |
| Scale form closed but Canvas did not use the scale | The UI treated command dispatch or an unselected snapshot as success. | Keep the form open until the snapshot matches `label`, `value`, `preciseValue`, `metric`, and `metricUnit` with `isSelected: true`. |
| Cached scale cannot be trusted | Local storage is missing required values or contains stale fields. | Validate cached data before rendering or sending it; Canvas remains the source of truth for selection. |
| Browser UI behaves unexpectedly after opening a document with scale metadata | Untrusted label/source content was inserted as HTML. | Render viewer and persisted metadata with `textContent` or safe DOM APIs, not `innerHTML`. |

## Calibration

| Symptom | Likely cause | Recovery |
| --- | --- | --- |
| Start calibration does nothing | No active numeric file index, or another calibration request is still active. | Wait for `fileReady`; ensure exactly one request ID is active; cancel/reset any prior flow. |
| Reference form never appears | No matching `finished` event was accepted. | Filter by `isFinished`, request ID when supplied, and active file index when supplied; start a fresh flow if the event never arrives. |
| Reference form appears but Calculate is blocked | The current example requires optional `measuredLength`. | Treat `measuredLength` as diagnostic; progress from the matching `finished` event instead. |
| Candidate appears but measurements do not change | The candidate was calculated but not applied. | Require a separate Apply action and wait for the selected snapshot returned by `calibration.apply()`. |
| Apply selects an unexpected scale or file | The returned snapshot does not match the active file/candidate. | Reject the result, verify file context and full candidate fields, then repeat the flow. |
| A new document cannot start calibration | The prior calibration request was not cancelled/reset during document change. | Cancel the request, clear calibration state, and ignore late events before opening another document or after `fileLoadFailed`. |

## Takeoff boundary

| Symptom | Likely cause | Recovery |
| --- | --- | --- |
| A measurement is visible but no quantity can be saved reliably | Tool activation or visible Canvas markup was mistaken for a result API. | Keep it as a draft. Verify a supported result event, response, or export before recording quantity, unit, and page scope. |
| Existing takeoff drafts no longer match the drawing | Document, scale, or calibration changed. | Invalidate or re-scope dependent drafts, then collect a new verified result. |

## What to capture before escalating

Record only the information needed to reproduce the issue:

1. SDK version, Canvas bundle/version, and affected example.
2. Document lifecycle stage and active `fileIndex`.
3. Request ID for calibration, when applicable.
4. Sanitized command payload and resulting snapshot/event.
5. Expected versus observed scale label, `metric`, `metricUnit`, and
   `preciseValue`.

Do not log document contents or sensitive user data. Add a new reproducible
finding to [`SOURCES.md`](../../../SOURCES.md) and the relevant workflow page.
