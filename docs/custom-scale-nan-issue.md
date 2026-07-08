# Diagnosis and Resolution of `NaN` Measurements on Custom Scales

This document details the diagnosis, symptoms, and permanent fixes applied to resolve `NaN` readouts on viewport measurement tools after configuring or selecting custom scales in the `@rasterex/viewer` SDK integration.

---

## 1. Symptoms
* When adding a custom scale through the calculator form (e.g., `1:50`), or when selecting an existing scale from the sidebar list, drawing subsequent length or area annotations on the document viewport would print `NaN` (or `NaN px` / `NaN m`) in the interactive overlay tooltips instead of physical dimensions.
* Metric and Imperial system display badges were inverted (showing "Imperial" when Metric was active, and vice versa).

---

## 2. Root Cause Analysis

### A. Missing `preciseValue` on Manual Scales
Under the hood, the Canvas measurement tools translate pixel distances on a drawing to real-world units using a floating-point scaling multiplier:
$$\text{Measured Length} = \text{Pixel Distance} \times \text{preciseValue}$$

The interface definition defines `preciseValue?: number` as an optional type parameter. However, if this field is missing or undefined (which was the case during manual scale addition), the internal geometry engines fall back to multiplying by `undefined`, resulting in `NaN`.

### B. Stripped Scale Metadata context on Selection
When click listeners were registered to items in the Scales Library list, the selected scale was being recreated manually by copying a hardcoded subset of fields:
```typescript
// BAD: Dropped preciseValue and internal viewer metadata
viewer.measurements.scale.add({
  scale: {
    label: scale.label,
    value: scale.value,
    metric: scale.metric,
    metricUnit: scale.metricUnit,
    dimPrecision: scale.dimPrecision,
    isSelected: true
  }
});
```
This stripped out the `preciseValue` field calculated by the backend calibration engine, immediately breaking subsequent measurements when switching back-and-forth between scales.

### C. Inverted Metric/Imperial Flag Mapping
The UI parsed the scale system flags as:
```typescript
selectedScale.metric === 1 ? "Imperial" : "Metric"
```
However, in the low-level SDK bindings, `1` represents **Metric** and `2` represents **Imperial**. This inversion caused Metric custom scales to be treated as Imperial, generating unit conversion lookup mismatches.

---

## 3. Resolution Applied

### 1. Re-establishing the Multiplier Calculations
We updated the scale builder submission logic to compute and pass `preciseValue` representing the ratio explicitly:
```typescript
const value = (actualVal / sheetVal).toString();
const preciseValue = actualVal / sheetVal; // e.g., 50.0

viewer.measurements.scale.add({
  scale: {
    label,
    value,
    preciseValue,
    metric: activeCalculatorSystem === "METRIC" ? 1 : 2, // 1=Metric, 2=Imperial
    metricUnit: unit,
    dimPrecision: precision,
    isSelected: true
  }
});
```

### 2. Preserving Properties via Spread Operators
Restored the spread operator (`...scale`) inside the scales list select listener to ensure all backend-generated properties (including `preciseValue`) are safely preserved during switches:
```typescript
viewer.measurements.scale.add({
  scale: {
    ...scale,
    isSelected: true
  }
});
```

### 3. Fixing Unit System Mappings
Updated all UI displays to check:
```typescript
const isImperial = (
  selectedScale.metric === "IMPERIAL" || 
  selectedScale.metric === 2 || 
  selectedScale.metric === "2"
);
lblUnitSystem.textContent = isImperial ? "Imperial" : "Metric";
```
