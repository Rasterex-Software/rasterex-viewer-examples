# Print Portion and Modern Annotations

Open the workshop sample using [Vanilla TypeScript](../../examples/vanilla-typescript/10-print-portion-and-modern-annotations/),
[React + Vite](../../examples/react-vite/10-print-portion-and-modern-annotations/),
[Angular](../../examples/angular/10-print-portion-and-modern-annotations/), or
[Next.js](../../examples/next/10-print-portion-and-modern-annotations/). Each example uses SDK 2.2.10.
Run `npm ci` and `npm run dev` in the project directory.

## Compare annotations with Count

1. Wait for the workshop PDF to open. Legacy is the initial appearance.
2. Select **Start Count** and click the drawing several times to place markers.
3. Select **Finish Count**. Switch to **Modern** to compare the same marker
   positions in the viewer. Switch back to **Legacy** to restore the original
   appearance.

The host checks for `countWorkflow` and `measurementAppearance` independently.
It calls `count.configure()` before activating the Count tool and waits for
`count.finish()` or the native finish event before enabling the appearance
switch again. The host updates the mode selector when Canvas confirms the
switch. The workshop remains open during both appearance changes.

[Hosted Modern vs Legacy demo](https://demo.rasterex.com/annotation-appearance)

## Print an area

1. Select **Print Portion**, then drag over an area in the viewer.
2. Choose a print size in the Canvas preview.
3. Select **Cancel** to return to the drawing, or **Print** to open the browser
   print dialog.

The host enables the button when Canvas advertises `printPortion`.
`viewer.tools.startPrintPortion()` resolves when Canvas starts selection.
The Canvas preview owns the rest of the interaction.

[Hosted Print Portion demo](https://demo.rasterex.com/print-portion)

## Verification

Both workflows use the published SDK API listed under `SDK-PRINT-MODERN`
in [SOURCES.md](../../SOURCES.md). All four production builds passed. Browser
testing with local Canvas verified Count placement and Finish, switching to
Modern, and starting or cancelling Print Portion in each framework. The
Vanilla TypeScript example also verified the preview and size controls,
switching back to Legacy, and sample loading with the default hosted viewer. If your viewer lacks one of the capabilities, the
example keeps the corresponding control disabled and identifies it in the
status bar. Add `?canvas=<encoded-viewer-url>` to use a different viewer.
