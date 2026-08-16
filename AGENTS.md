# Contributor Guide

This file defines the architectural boundaries and known protocol constraints
for working with the `@rasterex/viewer` SDK in this repository.

> [!IMPORTANT]
> Do not make assumptions or "guess" API shapes. All implementations in this repository must align strictly with the compiled `@rasterex/viewer` TypeScript exports and the low-level contracts documented on [Rasterex Docs](https://documentation.rasterex.com).

---

## 1. Directory & Architectural Standards

All examples in this repository must follow a strict modular structure:
1. **Self-Containment:** Every project folder (e.g., `vanilla-typescript/01-basic-document-loading/`) must be run-ready with its own `package.json`, `tsconfig.json`, and dependencies. Do not import files across project boundaries.
2. **Framework Isolation:** Avoid combining UI library code with core SDK interaction. Separate the visual layout from the SDK instance wrapper.
3. **No Globals:** Do not attach the viewer instance to `window` or global variables unless debugging is explicitly configured.

### Find implementation guidance first

This repository pairs runnable examples with verified implementation guidance.
Before adding or changing a workflow, use this route map, then read
`SOURCES.md` before relying on a claim.

| If the work involves | Read first | Start from |
| --- | --- | --- |
| Measurement tools or document readiness | `docs/measurement-calibration/measurement/README.md` | `examples/vanilla-typescript/03-measurement-calibration/` |
| Manual metric or imperial scale | `docs/measurement-calibration/scale/README.md` | `examples/vanilla-typescript/03-measurement-calibration/` |
| Calibration from a known line | `docs/measurement-calibration/calibration/README.md` | `examples/vanilla-typescript/03-measurement-calibration/` |
| Compare or interactively align two drawings | `docs/compare-and-align/README.md` | `examples/vanilla-typescript/05-compare-and-align/` |
| Takeoff, annotations, events, persistence, snapping, or extraction | `docs/INDEX.md` and the named topic page | The runnable example linked by that topic page |

Treat a topic marked “Research guide” as a discovery checklist, not as API
documentation. Do not fill an evidence gap by guessing an API shape.

When a change establishes a reusable behavior, update all three locations in
the same change:

1. The runnable example that demonstrates it.
2. The relevant `docs/` workflow page, including its verification status.
3. `SOURCES.md` with the authoritative source or runtime observation.

---

## 2. Core SDK Lifecycle Rules

When writing code to integrate the viewer, you must adhere to this sequence:

### 1. Dimension Verification
The viewer container must have physical, non-zero dimensions in the DOM before mounting:
```css
/* Good: Explicit dimensions */
.rx-viewer-container {
  width: 100%;
  height: 600px;
  min-height: 0;
}
```
If the container starts with `display: none` or has zero height, the iframe layout will render empty or collapse.

### 2. Initialization & Handshake Sequence
Never attempt to execute commands (e.g., opening documents, changing tools) before the connection handshake completes.
```typescript
// Good
const viewer = createViewer({ container: "#rx-viewer" });
await viewer.mount(); // Inserts iframe
await viewer.ready(); // Complete version/capability handshake

// You may now interact with domain APIs safely
await viewer.documents.open({ url });
```

### 3. Cleanup on Component Unmount
To prevent memory leaks and dangling event listeners, always invoke `destroy()`:
```typescript
// Good (React cleanup pattern)
useEffect(() => {
  const viewer = createViewer({ container: ref.current });
  // Mount and ready sequence ...
  
  return () => {
    viewer.destroy();
  };
}, []);
```

---

## 3. UI/UX Design & Responsiveness Standards (Bluebeam & AutoCAD Style)

All example applications built for this SDK must follow the workspace design patterns of premium desktop CAD and engineering review software (such as **AutoCAD** and **Bluebeam Revu**), but re-imagined with modern web styling (dark mode, glassmorphism, responsive transitions).

### 1. The Engineering Workspace Layout
Every example application must establish a clean, structured workspace consisting of the following zones:
*   **Header Panel:** Sleek top header for brand title, SDK version, and mobile menu toggles.
*   **Ribbon Toolbar (Top):** Horizontal bar directly below the header for active tools (e.g., File options, markup shapes, measurements, 3D orbits). Highlight active tools clearly.
*   **Left Navigation Sidebar:** A collapsible column (`360px` width) for structure trees, presets, page thumbnails, CAD layer lists, CAD blocks, and measurement scale managers.
*   **Main Viewport Container:** The main area where the viewer iframe is mounted.
*   **Status & Diagnostics Footer:** A monospace status bar displaying current operations, page counts, scale indexes, and logs.

### 2. Typography & Colors (Dark Slate Palette)
*   **Fonts:** Always import and use `'Outfit', sans-serif` for primary headers, inputs, and controls. Use `'JetBrains Mono', monospace` for status codes, logs, and coordinate displays.
*   **Palette:**
    *   Primary Background: `#080c14`
    *   Secondary Surface (Ribbon, Sidebar, Footer): `#0f172a`
    *   Interactive Cards / Active Buttons: `#1e293b`
    *   Accent Blue (Primary Action / Selected Tool): `#3b82f6` (hover: `#1d4ed8`)
    *   Borders: `#334155`
*   **Aesthetics:** Apply glassmorphism on floating elements and headers (`backdrop-filter: blur(12px)`). Avoid plain, basic flat UI buttons.
*   **Icons:** Use inline, crisp vector SVGs for all controls (PDF, CAD, Upload, URLs) instead of plain characters or custom font packages.

### 3. Mobile & Responsive Layout Controls
*   **Desktop Layout ($\ge 900px$):** Fixed control panel width (`360px`) on the left, with the remaining viewport filling the workspace.
*   **Tablet/Mobile Layout ($< 900px$):** 
    *   The header must expose a sidebar toggle button ($\equiv$).
    *   The controls sidebar must transition into an overlay drawer (`transform: translateX(-100%)`) with a dark, blurred backdrop behind it.
    *   **Auto-Collapse on Load:** Once a document load process begins (listening to the `documents.on("opening")` event), the sidebar drawer must automatically slide closed to provide maximum screen real estate to the viewer.

### 4. Viewer Viewport Constraints
*   The target element for the viewer iframe must have explicit dimensions:
    ```css
    .rx-viewer-container {
      width: 100%;
      height: 100%;
      min-height: 0;
      position: absolute; /* or relative, filling the parent viewport container */
    }
    ```
*   Always include a loading indicator/spinner absolute-centered in the viewport that is hidden once the handshake is resolved, plus a document-loading spinner overlay that triggers during document loading and hides upon document open completion/error.

---

## 4. Confirmed Workflow Issues & Protocol Nuances

As you write code or build new examples, refer to these documented protocol limitations.

### A. Compare and Align API (`viewer.compare`)
*   **The Issue:** The underlying Canvas comparison and alignment message protocol does not support request/correlation IDs.
*   **Consequence:** Commands like `viewer.compare.compare()` and `viewer.compare.align()` do not return a Promise that resolves when the operation is complete. They trigger event emissions (`comparisonComplete` or `comparisonError`) that are shared globally across the message channel.
*   **Best Practice:** Do not execute concurrent compare/align commands in the same iframe instance. Use event-driven UI state transitions:
    ```typescript
    // Listen for completion
    viewer.compare.on("comparisonComplete", (result) => {
      // Resolve UI loading spinner here
    });
    
    // Execute fire-and-forget command
    viewer.compare.compare({ backgroundUrl, overlayUrl });
    ```

### B. Local File Opening (`viewer.documents.openFile`)
*   **The Issue:** The low-level Canvas contract for local files (`viewFile`) only accepts:
    ```typescript
    type ViewFilePayload = File | { file: File; cacheId?: string; };
    ```
    If any extra properties (like `requestId`) are added to the payload, the Canvas web app may reject the payload or fail to process the file.
*   **SDK Handling:** The SDK generates an internal `requestId` to manage the Promise lifecycle on the client side, but **excludes** it from the postMessage payload sent to the iframe.
*   **Completion Signal:** There is no dedicated success response event for `viewFile`. The SDK infers success by watching the lifecycle sequence: `progressStart` -> `progressEnd` -> `fileInfo` / `fileTabs` / `pageList`.

### C. Block Visibility Updates (`viewer.blocks.setBlockVisibility`)
*   **The Issue:** Toggling block visibility is a one-way message. The Canvas engine does not emit a confirmation payload or a modified metadata snapshot specifically for this command.
*   **Consequence:** The SDK method returns `void` instead of a Promise.
*   **Best Practice:** Reflect state changes instantly in your local application UI rather than waiting for a confirmation from the viewer.

---

## 5. How to Document New Issues / Bugs

When building out examples, if you discover a protocol bug, API inconsistency, or integration hurdle, document it immediately below using this format:

### [Issue Template]
```markdown
### [ID] Title of the Issue
*   **Domain:** (e.g., `viewer.measurements`, `viewer.layers`)
*   **Description:** Explain what happens and why it fails.
*   **Workaround / Best Practice:** Provide a code snippet showing how to safely resolve or design around it.
```

---

## 6. Active Registry of Discovered Issues

*(New issues encountered during development will be appended here.)*

### 001 Custom Scale Calculations Fail with NaN Readouts
*   **Domain:** `viewer.measurements.scale`
*   **Description:** When registering custom scales manually via `viewer.measurements.scale.add()`, if the optional `preciseValue` multiplier is omitted, the Canvas measurement tools (e.g., Area, Length, Cumulative Path) fail to evaluate dimensions and display `NaN` on the viewport canvas. Some engine versions also require numeric measurement-system values `1` (Metric) or `2` (Imperial) instead of text strings `"METRIC"`/`"IMPERIAL"`. The current `03-measurement-calibration` Canvas bundle is a separate verified case: its saved-scale `metric` field uses the strings `"0"` (metric) and `"1"` (imperial), as documented in `SOURCES.md`.
*   **Workaround / Best Practice:**
    Always calculate and supply `preciseValue` explicitly representing the scale ratio, and use spread operators (`...scale`) when re-applying scales retrieved from snapshots so that internal metadata isn't dropped:
    ```typescript
    // When saving a scale (e.g., 1:50):
    const sheetVal = 1;
    const actualVal = 50;
    const preciseValue = actualVal / sheetVal; // 50.0
    
    viewer.measurements.scale.add({
      scale: {
        label: "1:50",
        value: "50",
        preciseValue,
        metric: 1, // 1 for Metric, 2 for Imperial
        metricUnit: "Meter",
        dimPrecision: 2,
        isSelected: true
      }
    });

    // When selecting an existing scale from a snapshot:
    viewer.measurements.scale.add({
      scale: {
        ...scale, // Always preserve internal properties like preciseValue
        isSelected: true
      }
    });
    ```

---

## 7. Measurement & Calibration Example Guardrails

For `examples/vanilla-typescript/03-measurement-calibration/`, read its
`AGENTS.md` and `README.md`, plus `SOURCES.md` and
`docs/measurement-calibration/`, before changing measurement, scale, or
calibration behavior. For this example, authority is:

1. The installed `@rasterex/viewer` declarations and implementation.
2. The active Canvas bundle configured by `viewerUrl`.
3. The example's workflow documentation.

The active Canvas bundle for that example uses scale system strings `"0"` for
metric and `"1"` for imperial when applying `metricUnit`. This is a
Canvas-specific override to the legacy numeric values described above: do not
change those strings to numbers without a fresh runtime verification.

- Treat `documents.on("fileReady")` as the only readiness signal for document
  controls. Keep `activeFileIndex` unset if the event does not provide a
  numeric `fileIndex`; never substitute `0`.
- Before opening another document, cancel any active calibration request and
  clear its request ID, candidate, reference display, and calibration UI.
  Also clear this state on `fileLoadFailed`.
- A manual scale is valid only when it has a finite positive `preciseValue`.
  Validate cached/local scales before rendering or reapplying them; never let
  stale persisted data bypass the same requirement.
- Confirm a scale only from a matching selected `scalesSnapshot`. Do not mark
  a locally persisted scale as saved/selected merely because an unselected
  snapshot contains a matching scale.
- Canvas document metadata is untrusted. Render scale labels, sources, and
  other snapshot values with DOM nodes and `textContent`, not interpolated
  `innerHTML`.
- Keep start and cancel calibration controls synchronized across the ribbon
  and sidebar, including their enabled/visible states.
