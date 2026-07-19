# Example 06: Annotations Management & Style Customizer (React)

This project demonstrates how to draw, inspect, style, filter, and delete drawing markups (Callout Notes, Rectangles, Arrows, Textboxes, Freehand Ink) inside a React 19 application.

---

## What This Example Demonstrates

1. **Markup Tools Toolbar:** Set active drawing mode (Note, Rect, Arrow, Text, Ink, Erase) via `viewer.tools.set(...)`.
2. **Interactive Selection & Properties:**
   - Detect selected annotations via the `selected` event.
   - Query style properties for selected markups via `viewer.styles.getAnnotationProperties({ guid })`.
3. **Style Customizer Panel:**
   - Customize stroke color presets, line width thickness, and opacity levels.
   - Apply styles dynamically to the *selected annotation* via `viewer.styles.setAnnotationProperties(...)` or apply them *globally to new annotations* via `viewer.styles.setGlobalAppearance(...)`.
4. **Markups List & Filters:**
   - Retrieve all drawing markups via `viewer.annotations.getData({ filter })` and filter them by type (Measurements, Text, Shapes).
   - Search markups by guid, author, or dimension value.
   - Toggle visibility on individual markups (`hide()` / `show()`) or toggle all markups concurrently.
   - Auto-save setting to commit markups immediately using the `created` event.

---

## React Ref Pattern (Stale Closure Resolution)

To prevent React event listeners from capturing stale state values from mount-time, `useRef` bindings track mutable settings (like `isAutoSave`, `listFilter`, `currentStyle`, and `selectedGuid`) inside SDK event handler callbacks:

```typescript
// Ref synchronization
const isAutoSaveRef = useRef(isAutoSave);
useEffect(() => {
  isAutoSaveRef.current = isAutoSave;
}, [isAutoSave]);

// Callback invocation
viewerInstance.annotations.on("created", async (event) => {
  // Read current value from ref safely
  if (isAutoSaveRef.current) {
    await viewerInstance.annotations.save();
  }
});
```

---

## How to Run This Example

1. Open your terminal in this directory (`examples/react-vite/06-annotations-management`).
2. Install package dependencies:
   ```bash
   npm install
   ```
3. Run the local development server:
   ```bash
   npm run dev
   ```
4. Open the local address in your browser to start drawing, inspecting, styling, and saving markups.
