# Example 01: Basic Document Loading (React)

This project demonstrates the core lifecycle steps required to embed the Rasterex viewer inside a React 19 / Vite application, complete the connection handshake, and open remote file URLs using React hook lifecycle management.

---

## What This Example Demonstrates

1. **Physical Container Dimensions:** Ensuring the mounting container has non-zero physical sizes to prevent layout collapses.
2. **Strict Component Lifecycle Teardown:** Creating the viewer instance and calling `viewer.destroy()` during unmounting to prevent memory leaks and dangling postMessage event listeners.
3. **React-specific Selector Ref Handling:** Targeting the element container using standard React `useRef` directly on the container `div` instead of query selectors.
4. **Opening Remote URLs:** Utilizing `viewer.documents.open` to request rendering files.
5. **Mobile Responsive Auto-Collapse:** Implementing a layout state selector that collapses the side panel drawer when document loading starts.

---

## Core API & React Integration Pattern

### 1. Initializing and Mounting the Viewer

In React, the viewer should be mounted within a `useEffect` hook. You can reference the mounting DOM node using a `useRef`.

```tsx
import { useEffect, useRef } from "react";
import { createViewer } from "@rasterex/viewer";

function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);

  useEffect(() => {
    let viewer: any = null;

    if (containerRef.current) {
      viewer = createViewer({
        container: containerRef.current,
        viewerUrl: "https://beta.viewer.viewsoft.com",
        debug: true
      });
      viewerRef.current = viewer;

      // Mount and start handshake sequence
      viewer.mount().then(() => viewer.ready());
    }

    // Teardown listener & destroy on unmount
    return () => {
      if (viewer) {
        viewer.destroy();
      }
    };
  }, []);

  return <div ref={containerRef} style={{ width: "100%", height: "100%" }} />;
}
```

### 2. File State Operations

Listen to events like `opening`, `fileInfo`, `pageList`, `opened`, and `failed` inside the mount hook to trigger React state updates:

```typescript
viewer.documents.on("opening", (event) => {
  setIsDocLoading(true);
  setMetadata(null);
});

viewer.documents.on("opened", (event) => {
  setIsDocLoading(false);
  console.log("Document loaded successfully!", event.activeId);
});
```

---

## Caveats & Protocol Pitfalls

> [!WARNING]
> **Container Dimensions:** The container element must have physical dimensions before calling `.mount()`. If it starts with `display: none` or has zero height, the iframe layout will render empty or collapse.
> 
> **React Strict Mode:** In React 18/19 Development Strict Mode, `useEffect` executes twice. The cleanup function returned by the effect executes `viewer.destroy()` on the first instantiation to prevent duplicate active iframe sessions.

---

## How to Run This Example

1. Open your terminal in this directory (`examples/react-vite/01-basic-document-loading`).
2. Install package dependencies:
   ```bash
   npm install
   ```
3. Run the local development server:
   ```bash
   npm run dev
   ```
4. Open the displayed local server URL in your browser to test document loading.
