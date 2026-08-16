# Compare and Align Workflow

This page describes the compare-and-align workflow demonstrated by
[`examples/vanilla-typescript/05-compare-and-align/`](../../examples/vanilla-typescript/05-compare-and-align/).
It is supported by the installed SDK declarations and implementation
(`COMPARE-001`), the runnable example (`EXAMPLE-005`), and its implementation
review (`REVIEW-005`) in [`SOURCES.md`](../../SOURCES.md).

## Use this in a POC

Use Compare when two different drawing sources should be analysed as an
overlay. Use Align when the operator must select corresponding points before
the result is produced. Both flows are asynchronous and complete through
events, not through a returned promise.

```text
mount → ready → subscribe to compare events
  → compare or align
  → progressStart / progressEnd
  → comparisonComplete or comparisonError
  → optionally save existing output
```

The viewer container must have non-zero dimensions, and `mount()` and
`ready()` must both complete before subscribing to or issuing commands.
Destroy the viewer and unsubscribe listeners when the host is removed.

## Normal integration: typed Compare API

Use the domain API for production workflows. Its payload requires one source
for the background and one for the overlay; each can be supplied as a URL or
as a file name. The two sources must be different. `dpi`, if supplied, must
be finite and positive.

```ts
const cleanups = [
  viewer.compare.on("progressStart", ({ message }) => {
    showBusy(message);
  }),
  viewer.compare.on("progressEnd", () => {
    hideBusy();
  }),
  viewer.compare.on("comparisonComplete", (result) => {
    if (!result) {
      // Interactive alignment has entered point-selection mode.
      showPointSelectionInstruction();
      return;
    }

    hideBusy();
    renderComparisonResult(result);
  }),
  viewer.compare.on("comparisonError", ({ message }) => {
    hideBusy();
    showError(message);
  }),
];

viewer.compare.compare({
  backgroundUrl: beforeUrl,
  overlayUrl: afterUrl,
  backgroundColor: "#ff0000",
  overlayColor: "#0000ff",
  equalColor: "rgb(128,128,128)",
  dpi: 96,
});
```

`viewer.compare.compare(...)` and `viewer.compare.align(...)` return `void`.
Do not `await` them or assume a command was successful merely because it was
sent. Treat `comparisonComplete` as success and `comparisonError` as failure.

## Alignment has two completion stages

An interactive `align(...)` flow may first emit `comparisonComplete` with no
result. This means the Canvas is ready for point selection; it is not the
terminal completion signal. Keep the operation active, tell the operator to
pick the required alignment points, and wait for a later non-empty result.

```ts
viewer.compare.align({
  backgroundUrl: beforeUrl,
  overlayUrl: afterUrl,
  dpi: 96,
});
```

Once the terminal result arrives, its `mode` can be `"compare"` or `"align"`.
For display metadata, prefer `backgroundUrl` and `overlayUrl`, with
`activeFileUrl` and `otherFileUrl` as supported fallbacks.

## Serialize every command

The underlying Canvas protocol has no caller-owned request or correlation ID.
Run only one compare, align, or compatibility save operation at a time. Keep
a local `operationInFlight` state, disable the Compare, Align, and Save
buttons while it is true, and reset it only from a terminal result or error.

This also prevents a completion event from being attributed to the wrong user
action. The SDK maintains a pending command internally, but the UI guard is
still required to communicate the state clearly and to avoid sending repeated
clicks into a shared event channel.

## Saving output

`viewer.compare.save({ outputName })` emits `compareSaveComplete` when Canvas
reports completion. It is a compatibility-only API and is deprecated for new
integrations; do not make a new workflow depend on it without a current
runtime verification. If it is enabled in an existing workflow, enable it
only after a terminal comparison/alignment result is available.

```ts
viewer.compare.on("compareSaveComplete", (outputName) => {
  showSaved(outputName ?? "comparison output");
});
```

## About the runnable example

Example 05 sends `compare` and `align` through `viewer.canvas.send(...)`.
That is intentional for its same-file preset demonstration: the typed
`viewer.compare` API rejects identical background and overlay sources.

Do not copy that raw command path into a normal integration. It bypasses the
typed API's validation and pending-command coordination. Use it only for a
separately verified Canvas-specific test case, with raw-message diagnostics
and no concurrent operations.

## Acceptance checklist

- [ ] Viewer has completed `mount()` and `ready()` before commands.
- [ ] Background and overlay sources are present and different for the typed
  API.
- [ ] Compare and Align controls are disabled while any operation is active.
- [ ] `progressStart`, `progressEnd`, `comparisonComplete`, and
  `comparisonError` all update the UI.
- [ ] An empty alignment completion remains in point-selection state.
- [ ] A non-empty completion is required before showing result metadata or
  enabling save.
- [ ] Save use is treated as deprecated compatibility behavior.
- [ ] Listener cleanups and `viewer.destroy()` run during teardown.
