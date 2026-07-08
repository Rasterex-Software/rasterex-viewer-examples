# Example 01: Basic Document Loading

This project demonstrates the core lifecycle steps required to embed the Rasterex viewer, complete the connection handshake, and open remote file URLs or local browser files.

---

## What This Example Demonstrates

1. **Explicit Layout Sizing:** Pre-configuring the target HTML element with non-zero dimensions to prevent iframe collapses.
2. **Asynchronous Connection Handshake:** Initializing, mounting, and performing the version/capability compatibility check via `await viewer.ready()`.
3. **Opening Remote URLs:** Loading engineering blueprints or documents directly from a remote file server with standard document caching strategies.
4. **Opening Local Files:** Handling browser file pick events and uploading raw files to the rendering server.
5. **Tracking Diagnostics & Document Events:** Capturing viewer lifecycle alerts (mount state, handshake status) and loading events (`opening`, `opened`, `failed`, `fileInfo`, `pageList`).

---

## Core API Reference

### 1. Mounting the Viewer
Initialize the viewer instance and attach it to a CSS-sized container selector.
```typescript
import { createViewer } from "@rasterex/viewer";

const viewer = createViewer({
  container: "#rx-viewer",
  viewerUrl: "https://beta.viewer.viewsoft.com",
  debug: true
});

await viewer.mount();
await viewer.ready();
```

### 2. Opening a Document URL
Pass the file URL and a unique display name. It is recommended to use a stable `cacheId` so that the server does not have to parse the file again on subsequent views.
```typescript
await viewer.documents.open({
  url: "https://example.com/drawing.dwg",
  displayName: "drawing.dwg",
  cacheId: "drawing_v1_cache_key"
});
```

### 3. Loading a Browser Local File
Use the browser's raw `<input type="file">` reference.
```typescript
const file = fileInput.files[0];
await viewer.documents.openFile(file, {
  cacheId: `local_${file.name}_${file.size}`
});
```

---

## Cavets & Protocol Pitfalls

> [!WARNING]
> **Container Dimensions:** The target container `#rx-viewer` must have explicit CSS height/width rules defined. If the container has `height: 0px` or `display: none` during mounting, the iframe will render collapsed.

> [!IMPORTANT]
> **Strict Local File Payloads:** The underlying Canvas postMessage schema for local file uploads (`viewFile`) is extremely strict. Adding additional fields to the payload (such as `requestId`) can crash the Canvas parser. The SDK handles this by tracking request state internally while sending only the raw `File` object or `{ file, cacheId }` structure over the wire. See [GEMINI.md](file:///N:/Aridian%20Technology/Viewsoft/NPM/github%20examples/GEMINI.md) for more details.

---

## How to Run This Example

1. Open your terminal in this directory.
2. Install the local package dependencies (this maps the SDK package from the `canvas-npm` sibling folder):
   ```bash
   npm install
   ```
3. Run the local development server:
   ```bash
   npm run dev
   ```
4. Open the displayed URL (e.g. `http://localhost:3000`) in your browser to interact with the demo.
