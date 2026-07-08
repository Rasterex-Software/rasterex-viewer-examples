# Project 07 - Styling & Properties Overrides

This project demonstrates the complete capabilities of the styling system in the `@rasterex/viewer` SDK. It teaches developers how to configure global visual defaults for future annotations and how to programmatically override styles, locks, and text contents on existing individual annotations.

---

## 1. Core API Workflows

### A. Global Appearance Defaults (`viewer.styles.setGlobalAppearance`)
This method configures the default style parameters that all future drawing actions (Rectangle, Arrow, Text, Note) will inherit upon creation:
```typescript
viewer.styles.setGlobalAppearance({
  strokeColor: "#ff0000",       // Border color (Hex or RGBA)
  fillColor: "rgba(255,0,0,0.25)", // Fill color
  textColor: "#ff0000",         // Custom text font color
  lineWidth: 3,                 // Thickness index
  lineStyle: 0,                 // 0 = Solid, 1 = Dashed, 2 = Dotted, 3 = Dash-Dot
  transparency: 10              // Opacity factor (0 to 100)
});
```

### B. Read Selected Annotation Properties (`viewer.styles.getAnnotationProperties`)
When an annotation is selected (manually on the canvas or programmatically via list interaction), retrieve its existing properties:
```typescript
const result = await viewer.styles.getAnnotationProperties({ guid });
if (result.success && result.props) {
  const { strokeColor, fillColor, lineWidth, lineStyle, transparency, locked, text } = result.props;
  // Update control inputs to match values
}
```

### C. Write Individual Style Overrides (`viewer.styles.setAnnotationProperties`)
Apply overrides directly to a specific annotation by its GUID:
```typescript
viewer.styles.setAnnotationProperties({
  guid: "annotation-guid-here",
  props: {
    strokeColor: "#22b14c",
    fillColor: "transparent",
    lineWidth: 5,
    locked: true,             // If true, disables drag and resizing on viewport
    text: "Updated text value" // Overrides Callout / Note text
  }
});
```

---

## 2. Key Gotchas & Best Practices

1. **Race Conditions During Selection:**
   If you programmatically clear drawing tools (`viewer.tools.clear()`) and immediately select an annotation in the same loop, the canvas engine may ignore the selection request. Introduce a small **`100ms` delay** to let the engine transition from drawing mode back to pointer selection mode.
2. **Locked State Implications:**
   Setting `locked: true` blocks users from moving or resizing the markup directly on the canvas, but it does **not** block programmatic style updates or deleting via `viewer.annotations.delete()`.
3. **Database Entities Nesting (`item.Entity`):**
   When querying database snapshots via `viewer.annotations.getData()`, properties like `UniqueID` and `DimText` are nested inside `item.Entity`, whereas direct drawing events structure them under `event.guid` or `event.data`. Normalize these items before reading properties.
