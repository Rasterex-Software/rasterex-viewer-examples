# Example 01: Basic Document Loading (Angular)

This project demonstrates how to initialize the Rasterex Web Viewer SDK, handle ready handshakes, load preset blueprints, and inspect document metadata inside a modern Angular 22 application.

---

## What This Example Demonstrates

1. **Angular Signals Binding:**
   - Real-time reactive state updates driven by Angular Signals (`status()`, `isHandshakeLoading()`, `fileName()`, etc.).
2. **Dimension Verification & Mount Sequence:**
   - Ensures the viewer container has non-zero physical layout dimensions in the DOM before mounting.
   - Triggers the mount and handshake sequence: `viewer.mount()` -> `viewer.ready()`.
3. **Diagnostics & Open Events:**
   - Listens to lifecycle callbacks (`iframe.mount.resolved`, `handshake.complete`) and document event streams (`opening`, `fileInfo`, `pageList`, `opened`, `failed`).
   - Updates loading overlays and files metadata details reactively.
4. **Cleanups on Unmount:**
   - Invokes `viewer.destroy()` inside `ngOnDestroy()` to avoid memory leaks.

---

## How to Run This Example

1. Open your terminal in this directory (`examples/angular/01-basic-document-loading`).
2. Install package dependencies:
   ```bash
   npm install
   ```
3. Start the Angular local development server:
   ```bash
   npm run start
   ```
4. Open the local address (usually `http://localhost:4200`) in your browser to test document loading.
