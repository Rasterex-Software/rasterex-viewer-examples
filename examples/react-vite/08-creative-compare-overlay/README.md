# Example 08: Creative Compare Overlay (React + Vite)

This project demonstrates an enterprise revision-review workspace for comparing and aligning engineering blueprints or CAD files using the `@rasterex/viewer` SDK.

It is designed with a futuristic cyber-deck / glassmorphic aesthetic (incorporating outfit-based typography, custom sliders, responsive overlays, and real-time event logs).

---

## Review Workflow

1. **Controlled comparison setup:**
   - Pre-configured color decks (e.g. Cyberpunk Neon Magenta & Cyan, Classic Bluebeam, Eco Green & Gold).
   - Custom real-time color pickers with visual HSL swatch indicators.
2. **Comparison quality:**
   - Sliders configured for custom DPI ranges (50–450) with speed/draft indicator badges (Fast Draft, Balanced, HD Render).
3. **Manual alignment:**
   - A floating visual HUD guide that tracks the alignment phase (Step 1: Point selection on Base, Step 2: Point selection on Overlay) with progress meters and Abort action commands.
4. **Auditable review:**
   - Add change clouds and callouts directly to the comparison result.
   - Show the live SDK annotation count and move the review through Draft, In review, and Approved gates.
   - No synthetic similarity score is displayed; the current compare API does not return one.
5. **Client presentation modes:**
   - Combined color comparison.
   - Individual Base A and Revised B tabs.
   - Timed A/B flicker at 1, 2, or 4 Hz.
   - Fit-to-window and grayscale presentation controls.
6. **Delivery options:**
   - `viewer.compare.save()` downloads the generated comparison composite.
   - `viewer.documents.export()` exports the active document with current markups and measurements.
   - `viewer.documents.print()` opens the browser print flow for the active review.
7. **Monospace event stream:**
   - A diagnostics deck styled like a developer console that lists system events, operations, and timestamps in real-time.
8. **Responsive drawer layout:**
   - Fully optimized for mobile screens. The control panel automatically slides out as an overlay drawer, and auto-collapses when a comparison progress begins to maximize viewer space.

## Review Stage

After a comparison completes, select **Review Stage** in the header to enter the edge-to-edge client presentation mode. The engineering workspace is replaced by an auto-hiding presenter dock with eye-state visibility controls for Base, Revised, and Changes, plus hold-to-peek, flicker, fit, grayscale, markup visibility, print, and export controls. Grayscale includes an application-level iframe filter fallback so it also works for generated raster comparison results.

Presentation shortcuts: `1` Base, `2` Revised, `3` Differences, `F` flicker, `G` grayscale, and `M` markups. Browser fullscreen is requested when available; the edge-to-edge stage remains active if fullscreen permission is denied.

---

## Technical Details

- **Framework:** React 19 + TypeScript + Vite
- **SDK Usage:** 
  - Mount & Ready lifecycle hooks.
  - Event-driven compare bindings: `progressStart`, `progressEnd`, `comparisonComplete`, `comparisonError`, and `compareSaveComplete`.
  - Direct execution via typed APIs: `viewer.compare.compare()`, `viewer.compare.align()`, and `viewer.compare.save()`.
  - Review APIs: `viewer.tools.set()`, `viewer.annotations.getData()`, `viewer.documents.export()`, and `viewer.documents.print()`.

## Protocol Constraint

Compare and align commands are event-driven, fire-and-forget operations. Do not run them concurrently. UI locks are released by `comparisonComplete` or `comparisonError`, not by awaiting the command.

---

## How to Run This Example

1. Open your terminal in this directory (`examples/react-vite/08-creative-compare-overlay`).
2. Install package dependencies:
   ```bash
   npm install
   ```
3. Run the development server:
   ```bash
   npm run dev
   ```
4. Access the web interface on the designated localhost port.
