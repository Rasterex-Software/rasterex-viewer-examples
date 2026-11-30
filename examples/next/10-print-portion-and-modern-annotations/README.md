# Print Portion and Modern Annotations

Run `npm ci` and `npm run dev` in this directory. The project uses
`@rasterex/viewer` 2.2.10 and opens the public workshop sample after Canvas
and the document are ready.

1. Start Count, click the drawing to place a few markers, then choose
   **Finish Count**.
2. Switch from **Legacy** to **Modern** and compare the same Count group.
3. Choose **Print Portion**, drag an area, then choose a print size or cancel
   in Canvas. The SDK confirms when selection starts.

The default Canvas comes from the SDK. To test another compatible Canvas,
add `?canvas=<encoded-viewer-url>` to the example URL. The example enables
each control after the viewer advertises its required capability.

[Workflow and verification notes](../../../docs/annotations/print-portion-and-modern.md)
