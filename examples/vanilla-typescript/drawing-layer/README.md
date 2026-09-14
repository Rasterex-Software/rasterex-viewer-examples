# The drawing layer

A working example of **[@rasterex/viewer](https://www.npmjs.com/package/@rasterex/viewer)**
embedded in an asset management platform.

It is built around the three jobs where maintenance work genuinely cannot be done in a table —
which is why all three are still done on a printout today:

| | | |
|---|---|---|
| **Commission a plant** | tags on the drawings against the asset register, both directions | today: two spreadsheets and a fortnight |
| **Plan an isolation** | mark the isolation points in sequence; they become the lockout checklist on the work order | today: a printout and a pen |
| **Red-line a change** | mark what the plant does not match; it becomes a change record with the mark-up attached | today: mark the print, photograph it, email it |

Every one of them ends the same way: a record in the host system that can find its way back to
the exact spot on the drawing.

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # dist/
npm run bundle       # bundle/index.html — one self-contained file to host anywhere
```

Requires Node 20.19+ or 22.12+.

---

## The rule this project is built on

> Nothing reaches the screen unless it came from the engine or from the host system.
> There is no third source.

Every value in the UI carries a chip saying which side it came from:

| | |
|---|---|
| **ENGINE** | the return value of an `@rasterex/viewer` call you can watch in the trace panel |
| **HOST** | the host system's own records — assets, work orders, history |

So there is no fake drawing, no pre-computed count and no fallback rendering. If the Canvas is
unreachable the page says so and stays empty. Features that are not wired to the engine are not
shown at all.

The application shell is deliberately generic and labelled *stand-in for your system*. It is
scaffolding so that the drawing layer has something to talk to — not a suggestion about how any
particular platform should be built.

---

## The file to read

**`src/engine.ts`** contains every line of Rasterex integration in this project. Nothing else
imports the SDK. Around 640 lines including comments, covering mount and handshake, opening a
document from a URL or a local `File`, reading blocks and their attributes, block geometry,
annotation tools and styling, the markup event stream, and measurement scales.

`npm run build` runs `tsc --strict` first, so the build fails the moment a call stops matching
the types shipped in the package.

```ts
const viewer = new RasterexViewer({ container, viewerUrl });
await viewer.mount();
await viewer.ready();

await viewer.documents.openFile(file);              // or .open({ url })

const snapshot = await viewer.blocks.getBlocks();   // hasAttribute flags what is worth asking
const indexes  = snapshot.blocks.filter(b => b.hasAttribute).map(b => b.index!);
const rows     = await viewer.blocks.getAttributes({ indexes });

await viewer.tools.set({ group: "annotation", action: "SHAPE_CLOUD", enabled: true });
viewer.annotations.on("createdWithDetail", e => /* store e.guid on your record */);
viewer.annotations.select({ guid });                 // drive the Canvas from your record
```

The host owns the record; the Canvas owns the position; a guid joins them. That round trip is
what the demo exists to show.

---

## Two things this build refuses to guess

**1. Attribute rows are never matched by array position.**
Each row from `getAttributes()` is tied to its block by `row.index`, or failing that by
`blockref` on one of its attributes. A row carrying neither is reported in the FactBox as
*unattributable* and excluded. Matching by position in the response produces a plausible, wrong
answer — worse than no answer.

**2. Connection failure is a deadline, not a spinner.**
Verified against 2.1.3: `connectTimeoutMs` and `readyTimeoutMs` are **advisory**. They do not
reject; internally they only fire the `iframe.mount.slow` and `handshake.slow` diagnostic events.
`mount()` resolves on the iframe's `load` event — which also fires for an error page — and
`ready()` then waits indefinitely. An integration that simply awaits `mount()` then `ready()`
hangs forever against an unreachable Canvas with nothing to catch. `connect()` in `engine.ts`
imposes its own deadline, destroys the viewer, and surfaces the failure.

---

## Layout

```
src/engine.ts     all SDK usage                     ← read this one
src/host.ts       HostAdapter + an in-memory stand-in for your tables
src/link.ts       the tag → record matching rule (host-side, no SDK)
src/tour.ts       the track chooser and self-guided walkthrough
src/tracks.ts     the three jobs: reconciliation, isolation, red-line
src/sample.ts     a real DXF, embedded, opened through documents.openFile()
src/views.ts      the host-side pages
src/ui.ts         rendering helpers, provenance chips, trace panel
src/main.ts       application wiring
scripts/inline.mjs  folds dist/ into one hostable file
```

## Configuration

`src/main.ts`:

```ts
const CONFIG = {
  viewerUrl: rx.DEFAULT_VIEWER_URL,   // "https://sandbox.rasterex.com"
  evaluation: { company: "…", email: "…" }
};
```

Point `viewerUrl` at your own Canvas deployment to run it self-hosted — it can also be changed
from the page itself. If the canvas never appears, the usual cause is the Canvas host refusing to
be framed from your origin: check `frame-ancestors` on that deployment.

## The sample drawing

`src/sample.ts` carries a real DXF as base64 and hands it to the engine through
`documents.openFile()` — the same path an uploaded file takes. A P&ID with 19 block references,
16 carrying attributes, and deliberate imperfections: a tag with no matching record, a tag that
only matches loosely, a duplicated tag, and a blank attribute value. Real drawings are like that,
and a demo that only works on a perfect file is not worth much.

---

## Working on this

`HANDOVER.md` is the developer brief: the architecture, the verified SDK findings that cost a
day each to discover, what is still unverified against a live Canvas, and where to extend.
