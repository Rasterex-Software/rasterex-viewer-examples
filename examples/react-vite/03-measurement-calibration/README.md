# Example 03: Measurement Calibration & Scales (React)

This project demonstrates how to calibrate blueprints using a known physical reference line, register custom scale ratios via sheet/actual dimension inputs, and use metric or imperial measurement tools (Length, Area, Path) inside a React 19 application.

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

---

## Core API & React Integration Pattern

### 1. The Calibration Flow

Visual calibration consists of three sequential API calls:

```typescript
// A. Start calibration drawing mode
const calibId = viewer.measurements.calibration.start();

// B. Calculate scale values after drawing ends
const calibResult = await viewer.measurements.calibration.calculate({
  requestId: calibId,
  measurementSystem: 1, // 1 = Metric, 2 = Imperial
  metricUnit: "Meter",
  calibrateCorrectionMetricValue: 5.0, // 5 meters
  dimPrecision: 2
});

// C. Apply calculated scale to document view
await viewer.measurements.calibration.apply({
  requestId: calibId,
  scale: calibResult.scale
});
```

### 2. Event Handlers & State Sync

The active scale configuration is synchronized React-reactively by listening to the scales snapshot event:

```typescript
useEffect(() => {
  viewer.measurements.scale.on("snapshot", (snapshot) => {
    // 1. Find active scale
    const active = snapshot.scales.find(s => s.isSelected);
    if (active) {
      setScaleText(`${active.label} = ${active.value}`);
    }
    // 2. Merge local custom history with API presets
    setScalesList(getMergedScales(snapshot.scales));
  });
}, []);
```

---

## Caveats & Protocol Pitfalls

> [!IMPORTANT]
> **Numeric System Type Mapping:** When calling `.calibration.calculate(...)` or `.scale.add(...)`, metric system parameters must be strictly set to the numerical representations `1` (Metric) or `2` (Imperial) instead of text strings `"METRIC"`/`"IMPERIAL"` in some engine versions.
> 
> **Calculated Scales Scaling Ratio:** When adding a custom scale ratio manually via the calculator, calculate the `preciseValue` representing the ratio (e.g., `actualVal / sheetVal`) and include all properties from the scale snapshot so that internal properties aren't dropped.

---

## How to Run This Example

1. Open your terminal in this directory (`examples/react-vite/03-measurement-calibration`).
2. Install package dependencies:
   ```bash
   npm install
   ```
3. Run the local development server:
   ```bash
   npm run dev
   ```
4. Open the local address in your browser to start calibrating, measuring, and managing scale libraries.
