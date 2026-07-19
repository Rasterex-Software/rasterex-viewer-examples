# Example 04: CAD Layers & Blocks (React)

This project demonstrates how to control CAD drawing vector metadata (DWG/DXF layers and blocks) inside a React 19 application. It queries layered components, manages block visibilities, and lazily fetches coordinates, boundary boxes, and CAD blocks attributes.

---

## What This Example Demonstrates

1. **CAD Layers Visibility:**
   - Toggle all layers via `viewer.layers.setVisibility({ all: true, visible })`.
   - Toggle individual layers via `viewer.layers.setVisibility({ id/index/name, visible })`.
   - Search/filter layers list reactively.
2. **CAD Block Visibility:**
   - Toggle specific blocks via `viewer.blocks.setBlockVisibility({ index, visible })`.
   - Apply instant React state updates for block visibility since `setBlockVisibility` is a fire-and-forget message returning `void`.
3. **Lazy-Inspection Details:**
   - Fetching detail boundaries (Width, Height, Max/Min X/Y coordinates) via `viewer.blocks.getDetails({ index })`.
   - Fetching block attribute data (keys and values sheet) via `viewer.blocks.getAttributes({ index })`.

---

## Core API & React Integration Pattern

### 1. Layers & Blocks Snapshot Retrieval

Query layers and blocks snapshots concurrently when the drawing is loaded:

```typescript
viewer.documents.on("opened", async (event) => {
  const [layersSnapshot, blocksSnapshot] = await Promise.all([
    viewer.layers.getLayers(),
    viewer.blocks.getBlocks()
  ]);

  setLayers(layersSnapshot.layers);
  setBlocks(blocksSnapshot.blocks);
});
```

### 2. Toggling Block Visibility

Because `setBlockVisibility` has a fire-and-forget contract returning `void` (with no response payload from the engine), the React state must be updated locally to keep the UI responsive and synced:

```typescript
const handleToggleBlock = (blockIndex: number, checked: boolean) => {
  viewerRef.current.blocks.setBlockVisibility({
    index: blockIndex,
    visible: checked
  });

  // Local state update
  setBlocks(prev => prev.map(b => b.index === blockIndex ? { ...b, visible: checked } : b));
};
```

---

## How to Run This Example

1. Open your terminal in this directory (`examples/react-vite/04-cad-layers-and-blocks`).
2. Install package dependencies:
   ```bash
   npm install
   ```
3. Run the local development server:
   ```bash
   npm run dev
   ```
4. Open the local address in your browser to start toggling layers, search blocks, and inspect CAD drawing attributes.
