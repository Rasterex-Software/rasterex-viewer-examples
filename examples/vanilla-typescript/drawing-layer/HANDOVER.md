# Developer handover

Everything worth knowing before you change this, including the things that cost a day to find
out. Read `src/engine.ts` first — it is the only file that touches the SDK.

---

## Shape of the project

```
src/engine.ts     ALL @rasterex/viewer usage — 636 lines, heavily commented
src/host.ts       HostAdapter interface + LocalDemoHost (in-memory stand-in)
src/link.ts       tag → asset matching rule. Host-side, no SDK
src/tracks.ts     the three workflows: reconciliation, isolation, red-line
src/tour.ts       track chooser + per-track walkthrough
src/views.ts      host-side pages (Work Orders, Changes, History)
src/sample.ts     a real DXF, base64, opened through documents.openFile()
src/ui.ts         render helpers, provenance chips, trace panel
src/main.ts       wiring — the big one, ~2000 lines
scripts/inline.mjs  folds dist/ into one hostable file
```

The split matters: **nothing outside `engine.ts` imports the package.** If you need a new SDK
call, add it there and export a narrow function — do not reach into the viewer from `main.ts`.
That is what makes it possible to answer "does this really run on your SDK" with a file path
instead of an argument.

`npm run build` runs `tsc --strict` before Vite, so the build breaks the moment a call stops
matching the shipped types. Keep it that way.

---

## The rule the UI enforces

> Nothing reaches the screen unless it came from the engine or from the host system.

Every value carries an **ENGINE** or **HOST** chip. No fake drawing, no pre-computed count, no
fallback rendering. If the Canvas is unreachable the page says so and stays empty. Features that
are not wired to the engine are not shown at all.

When you add something, it gets a chip or it does not ship. The demo's entire value is that a
sceptical developer can check it.

---

## SDK surface actually used

27 members, all verified against the `.d.ts` shipped in `@rasterex/viewer@2.1.3` under
`--strict`:

```
mount  ready  destroy  getInfo
documents.open  documents.openFile
blocks.getBlocks  getAttributes  getDetails  setVisibility
annotations.on  getData  select  delete
tools.set  tools.clear
styles.setGlobalAppearance  getAnnotationProperties  setAnnotationProperties
measurements.scale.get  scale.add
measurements.calibration.start  on  calculate  apply  cancel
diagnostics.on
```

---

## Things that will cost you a day if nobody tells you

### 1. The SDK timeouts are advisory. They do not reject.

Verified in 2.1.3: `connectTimeoutMs` and `readyTimeoutMs` only fire the `iframe.mount.slow` and
`handshake.slow` diagnostic events. `mount()` resolves on the iframe's `load` event — **which
also fires for a proxy error page** — and `ready()` then waits indefinitely.

An integration that just awaits `mount()` then `ready()` hangs forever against an unreachable
Canvas with nothing to catch. Measured: over two minutes before we gave up. `connect()` in
`engine.ts` wraps both in a `Promise.race` deadline, destroys the viewer and surfaces the
failure. Do not remove that.

### 2. Attribute rows must never be matched by array position.

Each row from `getAttributes()` is tied to its block by `row.index`, or failing that by
`blockref` on one of its attributes. A row carrying neither is reported as *unattributable* and
excluded. The tempting shortcut — assume the response comes back in request order — produces a
plausible, wrong answer, which is worse than no answer. Real DWGs also mix `TAG` / `Tag` /
`EQUIPMENT_NO`, so the lookup is case-insensitive.

### 3. The Canvas host must be laid out before you connect.

`#canvasHost` cannot be `display:none` while connecting. The SDK's iframe boots at zero size and
stalls on the handshake. The empty state is layered **over** a laid-out host, never instead of
it.

### 4. The sandbox reports `compatibility: degraded`.

On connect, the sandbox emits `viewerReady` using the Canvas broker message structure without
Protocol V1 handshake metadata. No capability is named as missing. In 2.1.3 this has only two
possible causes and one is practically impossible, so the Canvas most likely is not advertising
the `iframe` capability the SDK's matrix expects. Calls still work. `engine.ts` logs
`unsupportedCapabilities` and the full capability list so you can see it for yourself.

### 5. Calibration does not work against the sandbox.

The three-step flow (`start` → user draws a reference line → `on("finished")` →
`calculate({calibrateLength})` → `apply()`) is implemented in `engine.ts` and typed correctly,
but never lands against the sandbox. It was replaced in the UI by **Set scale**
(`measurements.scale.add()`, read back with `scale.get()`). The calibration code is left in as
real SDK surface — do not delete it, but do not surface it until someone verifies it against a
self-hosted Canvas.

### 6. Count is removed on purpose.

`annotations.setCountPointMode({guid, enabled})` suggests counting requires creating an
annotation first and then switching that annotation into count mode. Untested. The old Count
button activated and nothing observable happened, so it was cut rather than shipped broken.

---

## Not yet verified against a live Canvas

Worth doing before this gets shown to anyone technical:

- Does `blockref` actually appear on attribute rows in real files? The fallback path exists but
  has only been exercised against the DXF fixture.
- Does `measurements.scale.add()` genuinely land, or does it silently no-op like calibration?
- Does `styles.setAnnotationProperties({ guid, props: { text } })` visibly stamp a markup?

---

## The extension point

`HostAdapter` in `src/host.ts` is the seam. `LocalDemoHost` keeps everything in memory and
persists nothing; swapping that one class for something that talks to a real ERP or EAM is the
whole integration on the host side. The interface covers assets, work orders, maintenance
history, drawing links, isolation points and change records.

The asset register is a functional hierarchy — site → system → equipment — because that is how
real registers are shaped. A flat list gives away that the demo was built by someone outside the
industry. Two assets (`AST-4520`, `AST-4521`) exist in the register but not on the drawing, on
purpose: the reconciliation is supposed to find them.

## The sample drawing

`src/sample.ts` carries a real DXF as base64 and hands it to `documents.openFile()` — the same
path an uploaded file takes. 19 block references, 16 with attributes, and deliberate
imperfections: a tag with no matching record, a tag that only matches loosely, a duplicated tag,
a blank attribute value, mixed-case attribute names. **Do not "fix" these.** Real drawings are
like that, and a demo that only works on a perfect file is not worth much.

---

## Running and shipping

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # dist/ — tsc --strict runs first
npm run bundle       # bundle/index.html — one self-contained file, ~285 KB
```

Node 20.19+ or 22.12+.

`bundle/index.html` is what gets deployed; it drags straight into Netlify. Its only outbound
requests are the Canvas at `sandbox.rasterex.com` and three links in the About panel.

Point `viewerUrl` in `CONFIG` (`src/main.ts`) at your own Canvas to run it self-hosted — it can
also be changed from the page itself. If the canvas never appears, the usual cause is the Canvas
host refusing to be framed from your origin: check `frame-ancestors` on that deployment.
Framing from `*.netlify.app` is known to work.

---

## Two smaller conventions

- **No dead controls.** Three decorative buttons were removed from this build because clicking
  them did nothing. Anything you add either works or is not rendered.
- **The contact address** lives in one place: `openAbout()` in `src/main.ts`, as a `mailto:` with
  a pre-filled subject.

Questions: jonas@rasterex.com
