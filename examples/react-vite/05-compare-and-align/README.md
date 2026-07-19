# Example 05: Document Comparison & Alignment (React)

This project demonstrates how to compare two versions of a blueprint (Background vs Overlay) and align them using coordinate pairs inside a React 19 application.

---

## What This Example Demonstrates

1. **Compare Mode:** Overlay two PDF drawings using custom color mapping (e.g. Red for Version A, Blue for Version B, Grey for equal pixels).
2. **Align Mode (2-Point Alignment):** 
   - Visually align drawings that are shifted, scaled, or rotated.
   - Enter interactive point-picking mode, prompting the user to click reference alignment points.
3. **Print & Save output:** Saving the compared composite drawing to a PDF output file on the server.
4. **State Lock & Safety Guards:** 
   - Uses `operationInFlight` and `hasComparisonResult` states to prevent concurrent operations and disable the Save button before comparison calculations complete.

---

## Core API & React Integration Pattern

### 1. Initiating Compare and Align

Comparison operations use low-level messaging payloads via `viewer.canvas.send`:

```typescript
// A. Compare Base vs Overlay
viewer.canvas.send("compare", {
  backgroundUrl,
  overlayUrl,
  backgroundColor,
  overlayColor,
  equalColor,
  dpi
});

// B. Interactive alignment mode
viewer.canvas.send("align", {
  backgroundUrl,
  overlayUrl,
  backgroundColor,
  overlayColor,
  equalColor,
  dpi
});
```

### 2. Events-Driven Lifecycle

Because compare operations do not support Promises, we subscribe to global event listeners to drive loading overlays and progress indicators:

```typescript
useEffect(() => {
  // Triggers during analysis computations
  viewer.compare.on("progressStart", (event) => {
    setCompareLoadingOverlayVisible(true);
    setCompareLoadingOverlayText(event.message);
  });

  viewer.compare.on("progressEnd", () => {
    setCompareLoadingOverlayVisible(false);
  });

  // Triggers upon success
  viewer.compare.on("comparisonComplete", (result) => {
    if (!result) {
      // Ready for visual point picking (interactive align Stage 1)
      updateCompareStatus("Pick Points", "loading");
      return;
    }
    // Calculations completed (Stage 2)
    setHasComparisonResult(true);
    setOperationInFlight(false);
    updateCompareStatus("Compared", "complete");
  });

  // Triggers upon failure
  viewer.compare.on("comparisonError", (event) => {
    setOperationInFlight(false);
    setCompareLoadingOverlayVisible(false);
    updateCompareStatus("Error", "error");
  });
}, []);
```

---

## How to Run This Example

1. Open your terminal in this directory (`examples/react-vite/05-compare-and-align`).
2. Install package dependencies:
   ```bash
   npm install
   ```
3. Run the local development server:
   ```bash
   npm run dev
   ```
4. Open the local address in your browser to start comparing and aligning blueprints.
