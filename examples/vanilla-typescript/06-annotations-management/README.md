# Project 06 - Advanced Annotations & Markup Management

This project demonstrates how to implement a complete, professional engineering annotations manager using the `@rasterex/viewer` SDK. It features drawing tools, real-time list synchronization, programmatic selection, metadata inspection, style customizer overrides, bulk visibility controls, and selective markup deletions.

---

## 1. Setup & Installation
Every project in this repository is self-contained. To run this project:
```bash
# Navigate to the project directory
cd vanilla-typescript/06-annotations-management

# Install local dependencies
npm install

# Run the local Vite dev server
npm run dev
```
Open the dev server URL (e.g., `http://localhost:3005`) in your browser.

---

## 2. Workflows Demonstrated

### A. Drawing Markup Tools
Toggle active viewport drawing tools via the `viewer.tools` domain:
* Note / Sticky Callout: `viewer.tools.set({ action: "NOTE", group: "annotation", style })`
* Rectangle: `viewer.tools.set({ action: "SHAPE_RECTANGLE", group: "annotation", style })`
* Arrow: `viewer.tools.set({ action: "ARROW_SINGLE_END", group: "annotation", style })`
* Text Box: `viewer.tools.set({ action: "TEXT", group: "annotation", style })`
* Ink Freehand: `viewer.tools.set({ action: "INK", group: "annotation", style })`
* Erase: `viewer.tools.set({ action: "ERASE_ANNOTATION", group: "annotation" })`

### B. Querying & Rendering Annotations List
Retrieve the full registry of drawing markups and measurements via `viewer.annotations.getData()`:
```typescript
const result = await viewer.annotations.getData({ filter: "all" });
// Returns result.items containing AnnotationDataItem[]
```
Listen to events to trigger real-time redraws of the list:
* `viewer.annotations.on("created", ...)`
* `viewer.annotations.on("deleted", ...)`

### C. Programmatic Selection & Style Overrides
Selecting an item in the list highlights it in the viewport:
```typescript
viewer.annotations.select({ guid });
```
Listen to the `selected` event to load properties and bind them to the style inspector:
```typescript
viewer.annotations.on("selected", async (event) => {
  const result = await viewer.styles.getAnnotationProperties({ guid: event.guid });
  // Set inspector slider values to result.props...
});
```
Updating color, thickness, or opacity properties dynamically overrides styles on the active selection:
```typescript
viewer.styles.setAnnotationProperties({
  guid: selectedAnnotationGuid,
  props: { strokeColor, lineWidth, transparency }
});
```

### D. Programmatic Show/Hide Toggles
Control individual or bulk visibility states programmatically:
```typescript
// Hide a markup
await viewer.annotations.hide({ annotationIds: [guid] });

// Show a markup
await viewer.annotations.show({ annotationIds: [guid] });
```

### E. Annotation Deletions
Remove individual markups from the drawing database:
```typescript
viewer.annotations.delete({ guid });
```

---

## 3. Reference Table: Commands and Events

| Action | API Domain Command / Event | Key Options / Payload Parameters |
|:---|:---|:---|
| **Query Data** | `viewer.annotations.getData()` | `filter: "all" \| "annotations" \| "measurements"` |
| **Select Markup** | `viewer.annotations.select()` | `{ guid: string }` \| `{ uniqueId: string }` |
| **Delete Markup** | `viewer.annotations.delete()` | `{ guid: string }` |
| **Set Visibility** | `viewer.annotations.show()`, `hide()` | `{ annotationIds: string[] }` |
| **Change Styles** | `viewer.styles.setAnnotationProperties()`| `{ guid: string, props: AnnotationProperties }` |
| **Save Markups** | `viewer.annotations.save()` | Returns `Promise<SaveAnnotationsResult>` |
| **Created Event** | `viewer.annotations.on("created")` | Emits `AnnotationEvent` with `guid` and `data` |
| **Deleted Event** | `viewer.annotations.on("deleted")` | Emits `AnnotationEvent` with `guid` |

---

## 4. Key Integration Gotchas

1. **Active Drawing Tools Escape:**  
   Once a drawing tool is active, mouse actions on the canvas will draw markups. Pressing `Escape` or calling `viewer.tools.clear()` returns the cursor to Pointer Navigation Mode (Select/Pan).
2. **Transparency vs. Opacity:**  
   The viewer styles use `transparency` (where `0` is fully opaque and `100` is fully transparent), which is the mathematical inverse of standard web opacity. Remember to convert them before binding to slider elements:
   $$\text{transparency} = 100 - \text{opacityVal}$$
3. **Auto-Save Promise Teardown:**  
   `viewer.annotations.save()` performs network I/O to commit changes. If multiple annotation updates fire rapidly, wait for the save promise to resolve before triggering subsequent saves to avoid race conditions.
