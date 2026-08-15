# Example 02: Annotations & Styling (Next.js)

This App Router example mounts the Rasterex viewer in a client component, waits for the ready handshake, then provides markup tools and styling controls.

It demonstrates rectangle, arrow, text, and erase tools; global appearance defaults; selected-annotation property updates; document loading events; and optional annotation autosave.

## Run

```bash
cd examples/next/02-annotations-and-styling
npm install
npm run dev
```

The viewer container has explicit dimensions, and `destroy()` runs when the page component unmounts.
