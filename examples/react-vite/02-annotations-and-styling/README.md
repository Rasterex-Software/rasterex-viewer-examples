# Example 02: Annotations & Styling (React)

This project demonstrates how to implement a markup toolbar, manage selected annotation states, customize border color, width, and opacity variables, and configure manual/automatic saving routines using the Rasterex Viewer SDK within a React 19 application.

---

## What This Example Demonstrates

1. **Toolbar Management:** Mapping HTML button clicks to set active drawing actions (such as `SHAPE_RECTANGLE`, `ARROW_SINGLE_END`, `TEXT`, and `ERASE`).
2. **Reactive Active Styles:** Synchronizing React state variables (`strokeColor`, `lineWidth`, `opacity`) with the active tool's styles in a `useEffect` hook.
3. **Property Queries & Live Overrides:**
   - Listening to `selected` annotation event to display markup details (Type, Author, Creation Date) in the sidebar.
   - Adjusting selected annotation appearance options instantly via `viewer.styles.setAnnotationProperties`.
4. **Auto-Saving Pipelines:** Automatically calling `viewer.annotations.save()` on the `created` event callback, handled safely with React refs to avoid stale state closures.

---

## Core API & React Integration Pattern

### 1. Synchronizing Tool and Style States

A `useEffect` hook triggers a `.tools.set(...)` action whenever the user changes the active tool or customizes styling sliders:

```typescript
useEffect(() => {
  if (activeTool === "select") {
    viewer.tools.clear();
  } else if (activeTool === "erase") {
    viewer.tools.set({ action: "ERASE", group: "annotation" });
  } else {
    let action = "";
    if (activeTool === "rect") action = "SHAPE_RECTANGLE";
    else if (activeTool === "arrow") action = "ARROW_SINGLE_END";
    else if (activeTool === "text") action = "TEXT";

    viewer.tools.set({
      action,
      group: "annotation",
      style: {
        strokeColor,
        strokeWidth: lineWidth,
        strokeOpacity: opacity / 100
      }
    });
  }
}, [activeTool, strokeColor, lineWidth, opacity]);
```

### 2. Modifying Existing vs. Default Styles

When a styling control (such as line width) is adjusted:
- If an annotation is selected (`selectedGuid` is active), we modify its properties instantly.
- If no selection is active, we update the global appearance defaults for subsequent drawings.

```typescript
const handleLineWidthChange = (width: number) => {
  setLineWidth(width);
  if (selectedGuid) {
    viewer.styles.setAnnotationProperties({
      guid: selectedGuid,
      props: { lineWidth: width }
    });
  } else {
    viewer.styles.setGlobalAppearance({
      strokeColor,
      lineWidth: width,
      transparency: 100 - opacity
    });
  }
};
```

---

## Caveats & Protocol Pitfalls

> [!WARNING]
> **Stale Closures in Event Listeners:** Event callbacks registered during mounting (such as `viewer.annotations.on("created", ...)`) will capture state variables from the initial render. To implement features like *Auto-Save* correctly, store the current checkbox state in a mutable React `useRef` (e.g. `isAutoSaveRef.current`), and read from the ref inside the event callback.
> 
> **CAD Transparency Representation:** The SDK styles API accepts `transparency` instead of `opacity`. Transparency is the direct inverse of opacity (e.g., `transparency = 100 - opacity`).

---

## How to Run This Example

1. Open your terminal in this directory (`examples/react-vite/02-annotations-and-styling`).
2. Install package dependencies:
   ```bash
   npm install
   ```
3. Run the local development server:
   ```bash
   npm run dev
   ```
4. Open the local address in your browser to start drawing, customizing properties, and testing auto-save behaviors.
