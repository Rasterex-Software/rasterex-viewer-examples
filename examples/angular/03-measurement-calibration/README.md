# Example 03: Measurement Calibration & Scales (Angular)

This project demonstrates how to calibrate blueprints using a known physical reference line, register custom scale ratios via sheet/actual dimension inputs, and use metric or imperial measurement tools (Length, Area, Path) inside an Angular 22 application.

---

## What This Example Demonstrates

1. **Measurement Tools Selection:** Drawing length segments, polygon areas, or cumulative path point chains using `viewer.tools.set(...)` with action parameters.
2. **Interactive V2 Calibration:**
   - Starting the visual calibration session via `viewer.measurements.calibration.start()`.
   - Drawing a reference dimension line on the viewport.
   - Capturing the line length in pixels from the `finished` event callback.
3. **Calibrating Ratios:** Submitting pixel dimensions and target real-world sizes (e.g., metric values/units, or feet/inches) to compute drawing-level scale ratios.
4. **Scale Calculator & Library:**
   - Calculating arbitrary custom ratios (e.g. `1:25`, `1:48`) and applying them to the viewer.
   - Caching custom scales in `localStorage` and merging them into the active `scalesList` fetched from the SDK snapshot event.
5. **No-Ref Reactive Bindings:**
   - Using Angular signals (`signal`, `computed`, `effect`) to bind scales, tools, status, and logs reactively to the workspace.

---

## Core API & Angular Integration Pattern

### 1. The Calibration Flow

Visual calibration consists of three sequential API calls:

```typescript
// A. Start calibration drawing mode
const calibId = this.viewer.measurements.calibration.start();

// B. Calculate scale values after drawing ends
const calibResult = await this.viewer.measurements.calibration.calculate({
  requestId: calibId,
  measurementSystem: 1, // 1 = Metric, 2 = Imperial
  metricUnit: "Meter",
  calibrateCorrectionMetricValue: 5.0, // 5 meters
  dimPrecision: 2
});

// C. Apply calculated scale to document view
await this.viewer.measurements.calibration.apply({
  requestId: calibId,
  scale: calibResult.scale
});
```

### 2. Event Handlers & State Sync

The active scale configuration is synchronized Angular-reactively by listening to the scales snapshot event:

```typescript
this.viewer.measurements.scale.on("snapshot", (snapshot) => {
  // Find active scale
  const active = snapshot.scales.find(s => s.isSelected);
  if (active) {
    this.scaleText.set(`${active.label} = ${active.value}`);
  }
  // Merge local custom history with API presets
  this.scalesList.set(this.getMergedScales(snapshot.scales));
});
```

---

## Caveats & Protocol Pitfalls

> [!IMPORTANT]
> **Numeric System Type Mapping:** When calling `.calibration.calculate(...)` or `.scale.add(...)`, metric system parameters must be strictly set to the numerical representations `1` (Metric) or `2` (Imperial) instead of text strings `"METRIC"`/`"IMPERIAL"` in some engine versions.
> 
> **Calculated Scales Scaling Ratio:** When adding a custom scale ratio manually via the calculator, calculate the `preciseValue` representing the ratio (e.g., `actualVal / sheetVal`) and include all properties from the scale snapshot so that internal properties aren't dropped.

---

## How to Run This Example

1. Open your terminal in this directory (`examples/angular/03-measurement-calibration`).
2. Install package dependencies:
   ```bash
   npm install
   ```
3. Run the local development server:
   ```bash
   npm run start
   ```
4. Open the local address in your browser to start calibrating, measuring, and managing scale libraries.
