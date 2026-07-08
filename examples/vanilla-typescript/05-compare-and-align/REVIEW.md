# Review: 05 Compare And Align

Reviewed against:

- `compare.md`
- `align.md`
- `api.md`
- `@rasterex/viewer` compiled TypeScript declarations
- `vanilla-typescript/05-compare-and-align`

Build verification:

```powershell
npm run build
```

Result: passed.

## Findings

### 1. Solved: compare and align could be run concurrently

Location:

- `src/main.ts:237`
- `src/main.ts:269`

The Compare and Align buttons allow repeated clicks while an operation is active. The documented contract says `viewer.compare.compare(...)` and `viewer.compare.align(...)` return `void`; completion and failure arrive through shared global events such as `comparisonComplete` and `comparisonError`.

Because the protocol does not provide request or correlation IDs, concurrent compare or align commands can misattribute completion/error events, hide the wrong overlay, or leave the UI in an incorrect state.

Resolution: added an `operationInFlight` guard and disabled compare, align, and save controls while a compare/align operation is active. The guard resets on terminal `comparisonComplete` results and `comparisonError`, while the interactive-align no-payload `comparisonComplete` stage remains active for point selection.

### 2. Solved: Save was enabled before any comparison exists

Location:

- `src/main.ts:157`
- `src/main.ts:301`

`btnCompareSave` is enabled immediately after the viewer handshake completes. The save handler sends `viewer.compare.save(...)` even if no comparison or alignment has completed yet.

The docs describe save as saving comparison markup/output after compare/align output exists. Calling it before any comparison exists can produce a no-op or backend error while the UI only logs the request.

Resolution: added a `hasComparisonResult` state. Save now stays disabled until a terminal `comparisonComplete` result is received, remains disabled while compare/align is running, and the save handler guards against direct invocation before output exists.

### 3. Solved: failed initialization did not destroy the viewer or hide the spinner

Location:

- `src/main.ts:327`

If `viewer.mount()` succeeds but `viewer.ready()` fails, the catch block only updates the status. It does not clean up diagnostics subscriptions, destroy the mounted viewer, or hide/update the loading spinner.

This violates the repository lifecycle rule that viewer instances must call `destroy()` during cleanup, and it can leave a dead iframe and spinner in the viewport.

Resolution: added shared viewer cleanup that unsubscribes diagnostics/listeners and calls `viewer.destroy()`. The initialization failure path now runs cleanup, hides loading overlays, disables controls, and reports the error state.

### 4. Solved: metadata fell back too early for valid SDK result fields

Location:

- `src/main.ts:206`

The metadata panel only reads `result.backgroundUrl` and `result.overlayUrl`. The compiled SDK declarations also expose `activeFileUrl` and `otherFileUrl`.

If Canvas emits `activeFileUrl` / `otherFileUrl` instead of `backgroundUrl` / `overlayUrl`, the metadata panel will show generic fallback labels even though useful source fields are available.

Resolution: metadata now falls back through `backgroundUrl ?? activeFileUrl` and `overlayUrl ?? otherFileUrl`, using the same resolved values for display labels and element titles.

### 5. Solved: highlight animation hook was dead code

Location:

- `src/main.ts:218`
- `src/style.css:356`

The code toggles a `highlight` class on the metadata card, but no `.highlight` selector exists in the stylesheet. The intended visual confirmation never happens.

Resolution: added a `.details-card.highlight` animation so the existing class toggle produces a visible metadata confirmation.

## Notes

The implementation correctly follows the main compare/align API shape:

- `viewer.mount()` is awaited before `viewer.ready()`.
- Compare events are used instead of awaiting compare/align calls.
- `comparisonComplete` handles the interactive-align no-payload stage.
- `comparisonError` is handled as the failure path.
- `npm run build` completes successfully.

Additional diagnostics added after review:

- Compare and align payloads are logged before sending.
- Raw `viewer.canvas` `comparisonComplete` and `comparisonError` messages are logged.
- Domain-level compare complete/error payloads are logged.
- Compare save now uses a timestamped output name to avoid debugging collisions.
- Compare and align commands now use `viewer.canvas.send("compare", payload)` and `viewer.canvas.send("align", payload)` so same-file URL testing is allowed.
