 # Scale and Calibration Reference

**Status:** Current implementation reference  
**Last reviewed:** 2026-08-13  
**Audience:** Canvas implementers, iframe-host applications, and SDK integrators

This document is the consolidated reference for measurement scale and interactive
calibration. It describes the active Canvas broker contract only; it does not
introduce new broker messages, payload fields, events, capabilities, or error
codes.

Field-level calibration behavior is defined by
[Calibration V2 postMessage API](./CALIBRATION_V2_POSTMESSAGE_API.md). The
connected lifecycle and Canvas checklist are in the
[Calibration and Scale Implementation Guide](./CALIBRATION_AND_SCALE_IMPLEMENTATION_GUIDE.md).
If this reference and either of those documents differ, the V2 API is the
field-level source of truth and the implementation guide is the lifecycle
source of truth.

## Scope and terminology

| Term | Meaning |
| --- | --- |
| **Scale** | A saved relationship between a drawing/page distance and a real-world distance, held in the active file's scale list. |
| **Calibration** | A guided workflow that derives a scale from a user-picked reference line and a known real-world length. |
| **Candidate scale** | The scale returned by `calibrationScaleCalculated`. It is not saved or active until applied. |
| **Scale snapshot** | The `scalesSnapshot` event containing the current list and selected label. It is the authoritative confirmation of a saved/applied scale. |
| **Current file** | The active Canvas/RXCORE file. `fileIndex` is its transient open-file-list index, not a durable file identifier. |

Scale and calibration use the same per-file scale state. Calibration is not a
separate store: a successful `calibrationAddScale` saves and selects its
candidate in the same list managed by `getScales` and `addScale`.

## Preconditions, ownership, and security

1. Mount the iframe, wait for Canvas readiness, and open a document.
2. Enable scale and calibration controls only after `fileReady` or a successful
   SDK document-open operation. `fileInfo`, `fileTabs`, `pageList`, and
   `progressEnd` are not document-ready confirmations.
3. On `fileLoadFailed`, keep controls disabled and show the document-open
   failure. The calibration/scale contract has no dedicated failure event.
4. The host owns UI state, user input, retries, and command timeouts. Canvas
   owns reference-line selection, calculation, saved scale state, and emitted
   snapshots.
5. Send messages to the concrete viewer origin, never `"*"`. When receiving,
   require both `event.origin === viewerOrigin` and
   `event.source === iframe.contentWindow`.

Canvas currently has one active calibration session and one pending candidate
per iframe. Do not start a second flow while one is picking, calculating,
previewing, or applying.

## Broker envelope

All commands and events use this envelope:

```ts
type BrokerMessage = {
  type: string;
  payload?: unknown;
};
```

```ts
iframe.contentWindow?.postMessage({ type, payload }, viewerOrigin);
```

Generate a unique `requestId` for each calibration flow. Match incoming
calibration events to it when present. Scale snapshots have no request ID; use
the active file and current UI phase to decide whether a snapshot confirms an
operation.

## Lifecycle

```text
Host                                      Canvas / scale store
----                                      --------------------
document open ─────────────────────────▶ fileReady

getScales ─────────────────────────────▶ read active-file scales
scalesSnapshot ◀──────────────────────── current list + selected label

addScale ──────────────────────────────▶ save/select a supplied scale
scalesSnapshot ◀──────────────────────── authoritative result

calibrationStart ──────────────────────▶ reference-line selection
user picks two points                    measure page length
calibrationFinished ◀─────────────────── reference result
calibrationSet ─────────────────────────▶ calculate candidate
calibrationScaleCalculated ◀──────────── candidate scale
calibrationAddScale ────────────────────▶ save/select candidate
scalesSnapshot ◀──────────────────────── authoritative applied result
```

`calibrationCancel` is valid after start and before the final snapshot. It
clears the active session and pending candidate without applying a scale. There
is no cancel acknowledgement; restore the host UI to idle after sending it.

### Recommended host state machine

| State | Entered by | Allowed next action |
| --- | --- | --- |
| Idle | Initial, applied, cancelled, or recovered | Start, read/add scale. |
| Picking | `calibrationStart` sent | Wait for `calibrationFinished`; cancel. |
| Entering length | Matching finished event | Submit metric or imperial known length; cancel. |
| Preview | Matching calculated event | Apply the returned candidate; cancel. |
| Applying | `calibrationAddScale` sent | Wait for a matching active-file `scalesSnapshot`; recover on timeout. |

Do not send `calibrationSet` before a successful `calibrationFinished`, and do
not send `calibrationAddScale` before `calibrationScaleCalculated`.

## Scale commands and event

### `getScales`

Requests the current scale state for the active file (or supplied `fileIndex`).

```json
{
  "type": "getScales",
  "payload": { "fileIndex": 0 }
}
```

Canvas responds with `scalesSnapshot`. This event is not request-correlated.

### `addScale`

Adds a directly supplied scale to the active file's scale state. Use this when
the host already has a complete scale; use calibration when the operator must
derive it from a reference line.

```json
{
  "type": "addScale",
  "payload": {
    "fileIndex": 0,
    "scale": {
      "label": "1:50 Meter",
      "value": "1:50",
      "preciseValue": 50,
      "metric": "0",
      "metricUnit": "Meter",
      "dimPrecision": 2,
      "isSelected": true,
      "isGlobal": true
    }
  }
}
```

After a successful update, Canvas emits `scalesSnapshot`.

### `scalesSnapshot`

```ts
type MeasurementScalesSnapshot = {
  fileIndex?: number;
  fileName?: string;
  selectedLabel?: string;
  scales: MeasurementScale[];
  [key: string]: unknown;
};
```

Refresh all scale-list, selected-scale, page-scope, and measurement UI from
this event. A calculated calibration candidate alone does not confirm that the
scale is selected or persisted.

## Scale shape

```ts
type MeasurementScale = {
  label: string;
  value: string;                         // `page:real`, e.g. "1:50"
  preciseValue?: number;                 // exact real/page multiplier
  metric: "0" | "1" | "METRIC" | "IMPERIAL" | 0 | 1 | 2;
  metricUnit: MeasurementUnit;
  dimPrecision: number;
  isSelected: boolean;
  isGlobal?: boolean;
  pageRanges?: [number, number][];
  source?: string;
  imperialNumerator?: number;
  imperialDenominator?: number;
};

type MeasurementUnit =
  | "Millimeter" | "Centimeter" | "Decimeter" | "Meter" | "Kilometer"
  | "Inch" | "Feet" | "Yard" | "Mile" | "Nautical Miles";
```

Use canonical values in new integrations: `metric: "0"` for metric and
`metric: "1"` for imperial. The SDK accepts the wider union shown above for
Canvas compatibility. Use exact unit names; abbreviations such as `mm`, `m`,
`ft`, and `in` are not supported SDK unit names.

`pageRanges` are 1-based inclusive `[start, end]` pairs. Omit them for the
viewer default/global scope. When `totalPages` is supplied during calibration,
`[[1, totalPages]]` is marked global by the documented Canvas behavior.

For an imperial architectural label, `imperialNumerator` and
`imperialDenominator` describe the displayed page-inch fraction. They do not
replace the exact ratio in `value` or `preciseValue`.

## Calibration commands and events

### 1. `calibrationStart`

Starts Canvas/RXCORE reference-line selection and clears a previous measured
page length.

```json
{
  "type": "calibrationStart",
  "payload": {
    "requestId": "cal-20260813-001",
    "fileIndex": 0,
    "measurementSystem": "IMPERIAL",
    "unit": "Feet"
  }
}
```

| Field | Required | Current behavior |
| --- | --- | --- |
| `requestId` | Recommended | Trimmed and retained for correlation. Reuse it through calculate, apply, or cancel. |
| `fileIndex` | No | Selects an open file. Omit for the active file. |
| `measurementSystem` | No | `2` or `"IMPERIAL"` means imperial; other values mean metric. |
| `metricType`, `system`, `metric` | No | Compatibility aliases for the system. Use `measurementSystem` in new code. |
| `metricUnit`, `unit`, `displayUnit` | No | Compatibility aliases for the unit. Default is `Feet` for imperial and `Millimeter` for metric. |

If no system/unit field is supplied, Canvas retains RXCORE's current unit.

### 2. `calibrationFinished`

Canvas emits this after the user selects two points and RXCORE provides the
measurement.

```ts
type CalibrationFinishedPayload = {
  requestId?: string;
  fileIndex?: number;
  fileName?: string;
  isFinished: boolean;
  measuredLength: string;
};
```

Only continue when `isFinished` is true and the event belongs to the active
request/file. `measuredLength` is diagnostic output: Canvas retains the
reference measurement internally, so the host must not send it back. It is in
page inches for imperial mode and page millimeters for metric mode.

### 3. `calibrationSet`

Provides the known real-world length for the selected line and asks Canvas to
calculate a candidate. It does not save or apply the scale.

Metric example:

```json
{
  "type": "calibrationSet",
  "payload": {
    "requestId": "cal-20260813-001",
    "measurementSystem": 1,
    "metricUnit": "Meter",
    "calibrateCorrectionMetricValue": 10,
    "dimPrecision": 2,
    "pageRanges": [[1, 3]],
    "totalPages": 3
  }
}
```

Imperial example:

```json
{
  "type": "calibrationSet",
  "payload": {
    "requestId": "cal-20260813-001",
    "measurementSystem": "IMPERIAL",
    "feet": 20,
    "inches": 7,
    "dimPrecision": 2
  }
}
```

| Field group | Requirement and behavior |
| --- | --- |
| `requestId` | Required when start used one; after trimming, it must match the active session. |
| `fileIndex` | Optional; must refer to the file active at start. |
| System and unit | Use the same canonical fields/aliases as start. The default system is metric and default metric unit is `Millimeter`. |
| Metric length | Provide a positive `calibrateCorrectionMetricValue` (or compatibility alias `calibrateLength`) and `metricUnit`. |
| Imperial length | Provide `calibrateCorrectionFeetValue`/`feet`, `calibrateCorrectionInchValue`/`inches`, or both; their total must be positive. |
| Precision | `dimPrecision` is a non-negative integer; default `2`. `precisionValue` and `precision` are legacy fallbacks. |
| Page scope | `pageRanges` is optional. `totalPages` describes global scope when ranges span all pages. |

Do not mix metric correction fields with feet/inches. The documented calculation
is `real length / measured page length`. Metric real length is converted to
millimeters first; current factors are Millimeter 1, Centimeter 10, Decimeter
100, Meter 1000, Kilometer 1,000,000, Nautical Miles 185,200,000, and Inch
25.4. An unknown metric unit currently uses factor 1, so integrations should
only send the listed exact values.

If the session is inactive/stale, the file does not match, no positive reference
measurement exists, input is invalid, or RXCORE is unavailable, Canvas may
silently ignore this command. Use a timeout and recovery UI rather than
assuming a structured error event.

### 4. `calibrationScaleCalculated`

```ts
type CalibrationScaleCalculatedPayload = {
  requestId?: string;
  fileIndex?: number;
  fileName?: string;
  scale: MeasurementScale;
};
```

Store this exact `scale` as a preview. Do not modify calculated values. Metric
labels are display-rounded to two decimals; imperial page-inch labels round to
the nearest 1/64. `value` and `preciseValue` preserve the exact scale.

### 5. `calibrationAddScale`

Saves and selects the candidate in the shared active-file scale list.

```json
{
  "type": "calibrationAddScale",
  "payload": {
    "requestId": "cal-20260813-001"
  }
}
```

`scale` is optional. Without it Canvas uses the latest pending candidate;
otherwise send the unmodified `scale` received in
`calibrationScaleCalculated`. Canvas defaults `source` to `calibrate`, forces
`isSelected: true`, and derives `preciseValue` from `value` when absent. Wait
for `scalesSnapshot` before declaring success.

### 6. `calibrationCancel`

```json
{
  "type": "calibrationCancel",
  "payload": { "requestId": "cal-20260813-001" }
}
```

Canvas stops calibration, restores snap state where needed, and clears pending
state. `requestId` is accepted but is not validated by the current Canvas
implementation. No acknowledgement is emitted.

The V2 aliases `startCalibrationV2`, `setCalibrationV2`,
`addCalibrationScaleV2`, and `cancelCalibrationV2` behave like the canonical
commands. New integrations should use the canonical names above.

## Complete secure iframe example

```ts
const iframe = document.querySelector<HTMLIFrameElement>("#viewer")!;
const viewerOrigin = "https://viewer.example.com";
let requestId: string | undefined;
let phase: "idle" | "picking" | "entering" | "preview" | "applying" = "idle";
let candidate: MeasurementScale | undefined;

function send(type: string, payload: Record<string, unknown>): void {
  iframe.contentWindow?.postMessage({ type, payload }, viewerOrigin);
}

window.addEventListener("message", (event: MessageEvent) => {
  if (event.origin !== viewerOrigin || event.source !== iframe.contentWindow) return;

  const message = event.data as { type?: string; payload?: any };
  if (message.type === "calibrationFinished" &&
      message.payload?.requestId === requestId && message.payload.isFinished) {
    phase = "entering";
    showKnownLengthForm();
  }

  if (message.type === "calibrationScaleCalculated" &&
      message.payload?.requestId === requestId) {
    candidate = message.payload.scale;
    phase = "preview";
    showCandidate(candidate.label);
  }

  if (message.type === "scalesSnapshot" && phase === "applying") {
    phase = "idle";
    candidate = undefined;
    renderScales(message.payload.scales, message.payload.selectedLabel);
  }
});

function startCalibration(): void {
  requestId = crypto.randomUUID();
  phase = "picking";
  send("calibrationStart", {
    requestId, measurementSystem: 1, metricUnit: "Meter"
  });
}

function calculate(knownMeters: number): void {
  if (phase !== "entering" || !requestId) return;
  send("calibrationSet", {
    requestId, measurementSystem: 1, metricUnit: "Meter",
    calibrateCorrectionMetricValue: knownMeters, dimPrecision: 2
  });
}

function apply(): void {
  if (phase !== "preview" || !requestId || !candidate) return;
  phase = "applying";
  send("calibrationAddScale", { requestId, scale: candidate });
}

function cancel(): void {
  if (requestId) send("calibrationCancel", { requestId });
  phase = "idle";
  candidate = undefined;
}
```

`showKnownLengthForm`, `showCandidate`, and `renderScales` are host UI
functions. Add timers for picking, calculation, and applying; if one expires,
send `calibrationCancel`, return to idle, and allow a fresh attempt.

## SDK mapping

Use `@rasterex/viewer` APIs where the SDK is present; they are thin wrappers
over the same Canvas broker messages.

| SDK API | Broker contract |
| --- | --- |
| `viewer.measurements.scale.request/get/add/on("snapshot")` | `getScales`, `addScale`, `scalesSnapshot` |
| `viewer.measurements.calibration.start(...)` | `calibrationStart` |
| `calibration.on("finished", ...)` | `calibrationFinished` |
| `calibration.calculate(...)` / `on("scaleCalculated", ...)` | `calibrationSet` / `calibrationScaleCalculated` |
| `calibration.apply(...)` | `calibrationAddScale` → `scalesSnapshot` |
| `calibration.cancel(...)` | `calibrationCancel` |

The SDK rejects `calculate(...)` and `apply(...)` when their expected event
does not arrive before the configured timeout. Canvas retains ownership of its
defaults and invalid-input behavior.

## Validation, recovery, and test checklist

### Host application

- [ ] Validate a document is active before enabling any control.
- [ ] Use a concrete target origin and validate message origin and source.
- [ ] Generate and retain one unique request ID per calibration run.
- [ ] Correlate calibration events by request ID and file; do not react to stale events.
- [ ] Require a positive known metric length or positive total imperial length.
- [ ] Keep metric and imperial correction fields mutually exclusive.
- [ ] Do not edit the returned candidate before apply.
- [ ] Treat `scalesSnapshot`, not the calculated event, as successful apply confirmation.
- [ ] Time out missing events, cancel safely, and provide retry UI.
- [ ] Verify a post-apply length measurement uses the selected scale.

### Canvas broker

- [ ] Safely ignore/reject set requests before a positive reference measurement exists.
- [ ] Bind the session to the active file at start and prevent cross-file apply.
- [ ] Retain one active request and candidate per iframe.
- [ ] Clear measurement and candidate state on cancel.
- [ ] Persist the accepted candidate through the same store as `addScale`.
- [ ] Select the accepted scale and emit the updated `scalesSnapshot`.
- [ ] Keep events in `{ type, payload }` form.
- [ ] Do not claim success for stale or invalid input when no structured error event exists.

## Known contract limits

- There is no dedicated calibration failure event or cancel acknowledgement.
- Browser iframe load errors cannot reliably identify server status, DNS, or
  network causes; document-open outcomes must come from the Canvas contract.
- Canvas outbound messaging may currently use a wildcard target internally.
  Parent applications must still send to, and validate against, a concrete
  origin. Configuring Canvas with an explicit parent target origin remains the
  production-hardening direction.
- `fileIndex` is transient. Do not persist it as an application document ID.

## Related documents

- [Calibration V2 postMessage API](./CALIBRATION_V2_POSTMESSAGE_API.md)
- [Calibration and Scale Implementation Guide](./CALIBRATION_AND_SCALE_IMPLEMENTATION_GUIDE.md)
- [Measurement Scale component reference](./components-measurement-scale.md)
- [Measurement Calibration component reference](./components-measurement-calibration.md)
- [SDK scale reference](../live-npm/measurements/scale.md)
- [SDK calibration reference](../live-npm/measurements/calibration.md)
