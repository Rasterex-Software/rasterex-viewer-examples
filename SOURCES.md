# Sources and Verification Notes

This is the repository-wide evidence register. Begin with the applicable page
in [docs/](docs/INDEX.md), then use the source IDs below to verify its claims.
Record the date and result of every new runtime investigation here.

## Documentation map

| Workflow or topic | Canonical repository page | Status |
| --- | --- | --- |
| Measurement | [docs/measurement-calibration/measurement/README.md](docs/measurement-calibration/measurement/README.md) | Verified workflow |
| Manual scale | [docs/measurement-calibration/scale/README.md](docs/measurement-calibration/scale/README.md) | Verified workflow |
| Calibration | [docs/measurement-calibration/calibration/README.md](docs/measurement-calibration/calibration/README.md) | Verified workflow |
| Compare and align | [docs/compare-and-align/README.md](docs/compare-and-align/README.md) | Verified workflow |
| Takeoff | [docs/takeoff/README.md](docs/takeoff/README.md) | Research guide |
| Annotations | [docs/annotations/README.md](docs/annotations/README.md) | Research guide |
| Events | [docs/events/README.md](docs/events/README.md) | Research guide |
| Persistence | [docs/persistence/README.md](docs/persistence/README.md) | Research guide |
| Snapping | [docs/snapping/README.md](docs/snapping/README.md) | Research guide |
| Extraction | [docs/extraction/README.md](docs/extraction/README.md) | Research guide |
| Troubleshooting | [docs/measurement-calibration/troubleshooting/README.md](docs/measurement-calibration/troubleshooting/README.md) | Verified diagnostics for measurement scope |

The older [scale and calibration reference](docs/measurement-calibration/SCALE_AND_CALIBRATION_REFERENCE.md)
is background material only. Its related-document links do not currently
resolve in this repository; do not use it as a workflow authority.

The [takeoff guide](docs/takeoff/README.md) is grounded in the verified
measurement, scale, and calibration prerequisites only. It does not establish
a Rasterex takeoff or measurement-result extraction API.

## Implementation evidence

| ID | Supports | Source | What it establishes | Location / access |
| --- | --- | --- | --- | --- |
| SDK-001 | Measurement, scale, calibration | Installed SDK v2.0.1 | Exported TypeScript APIs, events, options, and wrapper behavior | `examples/vanilla-typescript/03-measurement-calibration/node_modules/@rasterex/viewer/dist/` |
| MEAS-001 | Measurement, scale, calibration | Measurements implementation | Commands, snapshot waits, request IDs, and payload forwarding | `examples/vanilla-typescript/03-measurement-calibration/node_modules/@rasterex/viewer/dist/domains/measurements/MeasurementsApi.js` |
| DOC-001 | Measurement, calibration | Documents implementation | `fileReady` / `fileLoadFailed` document lifecycle | `examples/vanilla-typescript/03-measurement-calibration/node_modules/@rasterex/viewer/dist/domains/documents/` |
| CANVAS-001 | Scale | Active Canvas bundle | Runtime interpretation of scale system codes and units | `https://sandbox.rasterex.com/main.14fde5c1b511a621.js` |
| EXAMPLE-003 | Measurement, scale, calibration | Vanilla TypeScript measurement/calibration example | UI wiring, diagnostic logging, and expected flows | `examples/vanilla-typescript/03-measurement-calibration/src/main.ts`, `index.html`, and `src/style.css` |
| EXAMPLE-REACT-003 | Measurement, scale, calibration | React measurement/calibration example | React implementation of the verified `03` workflow | `examples/react-vite/03-measurement-calibration/src/App.tsx` |
| COMPARE-001 | Compare, align, compatibility save | Installed SDK v1.1.2 | Typed payload validation, shared event contract, interactive alignment state, and deprecated save API | `examples/vanilla-typescript/05-compare-and-align/node_modules/@rasterex/viewer/dist/domains/compare/` |
| EXAMPLE-005 | Compare and align | Vanilla TypeScript compare-and-align example | Runnable workspace UI, serialized operation state, event-driven completion, and diagnostics | `examples/vanilla-typescript/05-compare-and-align/src/main.ts`, `index.html`, and `src/style.css` |
| REVIEW-005 | Compare and align | Example implementation review | Build result, reviewed concurrency, save gating, cleanup, and metadata handling | `examples/vanilla-typescript/05-compare-and-align/REVIEW.md` |
| PUBLIC-001 | General setup | Rasterex public docs | General SDK setup and lifecycle guidance | <https://documentation.rasterex.com/> |

## Confirmed runtime behavior — 2026-08-13

**Scope:** `examples/vanilla-typescript/03-measurement-calibration/` with the
Canvas bundle identified by `CANVAS-001`. These findings do not automatically
apply to another Canvas bundle or SDK version.

- Canvas accepts a manual scale with `preciseValue` and returns it in
  `scalesSnapshot`.
- The Canvas scale manager applies metric units only when the scale's `metric`
  value is the string `"0"`; it uses `"1"` for imperial. Sending numeric
  values can persist a scale while leaving the displayed unit at Millimeter.
- `fileIndex` is transient and must be refreshed on every `fileReady` event.
- `addScale` does not return a result; verify it with `scale.get(...)` or a
  matching `scalesSnapshot`.
- Manual scale page ranges are passed through Canvas as 1-based inclusive
  nested arrays. This example exposes them only for manual scales; calibration
  page ranges are not yet part of its UI.
- Calibration produces a candidate first. The candidate is not an active
  measurement scale until `calibration.apply(...)` resolves with a snapshot.

## Implementation review — 2026-08-15

**Scope:** `EXAMPLE-003`, reviewed against `MEAS-001` and `DOC-001`.

- The current `fileReady` handler substitutes `0` when `fileIndex` is absent;
  the measurement/calibration guides document that a new POC must instead wait
  for a numeric index.
- The current document-opening and `fileLoadFailed` handlers do not cancel or
  clear an active calibration request; a new POC must do both before accepting
  events for another document.
- `CalibrationFinishedEvent.measuredLength` is optional, but the current form
  requires it before calculation. New implementations must use a matching
  `finished` event as the progression signal and treat the value as diagnostic.
- The current scale cache permits a missing `preciseValue`; its snapshot
  persistence does not require the matching scale to be selected; and existing
  scale selection confirms only its label. The scale guide documents the full
  validation and snapshot-match requirements for a new POC.
- The current scale-list UI interpolates Canvas and persisted scale metadata
  with `innerHTML`. A new POC must render this metadata with `textContent` or
  equivalent safe DOM APIs.

## React implementation check — 2026-08-15

**Scope:** `EXAMPLE-REACT-003`, compiled with its local SDK v2.0.1 dependency.

- A successful `viewer.ready()` now enables controls independently of the
  optional diagnostics event.
- A successful `documents.open()` result supplies the same verified
  `fileReady` payload used by the global lifecycle listener, and is used to
  initialise the active file and request its scale snapshot.
- The iframe no longer uses a desktop CSS transform; this avoids visual and
  pointer-coordinate divergence.
- `npm run build` passed after these changes. This is a compile-time check,
  not a replacement for exercising the live Canvas document workflow.

## Compare and align review — 2026-08-16

**Scope:** `EXAMPLE-005` against the installed SDK identified by
`COMPARE-001`.

- Compare and align are event-driven `void` commands. `comparisonComplete`
  and `comparisonError` are the terminal signals; alignment can first emit an
  empty completion while it waits for point selection.
- The API accepts URL or file-name sources and rejects matching background and
  overlay sources. Example 05 intentionally bypasses this validation with raw
  Canvas messages solely so its same-file preset can be demonstrated.
- The event protocol has no caller-owned correlation ID. Example 05 uses an
  `operationInFlight` guard and does not allow concurrent compare, align, or
  save actions.
- `compare.save` is marked deprecated in the installed declarations and is
  documented only as compatibility behavior.

## Adding a source or finding

Add a source only when it directly supports a behavior used by this project.
For runtime claims, include the Canvas version or bundle URL when available,
the date checked, the runnable example or test context, and the observable
result. Link the finding from the relevant page in `docs/`.

Do not treat old examples, unverified copied snippets, or inferred payload
shapes as sources. A topic remains a research guide in `docs/INDEX.md` until
its contract is supported by this register.

## Print Portion and Modern Annotations

- `SDK-PRINT-MODERN` refers to the published `@rasterex/viewer@2.2.10` declarations
  and implementations for `ToolsApi.startPrintPortion`,
  `StylesApi.setMeasurementAppearance`, and `CountApi`. The four runnable
  projects pin this version in their lockfiles. Each project's installed
  SDK exposes these APIs under `node_modules/@rasterex/viewer/dist/`.
- The [workflow page](docs/annotations/print-portion-and-modern.md) links the
  runnable examples and records the feature checks.
- Browser verification on 2026-11-30 used local Canvas and the published
  SDK. Each framework opened the workshop plan, placed and finished a Count
  marker, switched to Modern, and started and cancelled Print Portion.
  Vanilla TypeScript also opened the native Print preview and returned to
  Legacy. Its default hosted viewer opened the same sample and enabled all
  three controls.
