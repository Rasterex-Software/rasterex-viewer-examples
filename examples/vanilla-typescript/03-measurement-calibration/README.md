# Measurement and Calibration

A standalone vanilla-TypeScript example for Rasterex Viewer measurement tools,
manual scales, and Canvas-based calibration.

## What works here

- Open PDF/CAD documents from a URL or preset.
- Add and select manual metric or imperial scales.
- Use Distance, Area, and Path measurement tools.
- Calibrate a drawing from a picked reference line, review Canvas's calculated
  scale, then apply it.
- Inspect lifecycle and scale diagnostics in the footer and browser console.

## Start

```bash
npm install
npm run dev
```

To produce a production build:

```bash
npm run build
```

## Documentation

- [Measurement overview](../../../docs/measurement-calibration/measurement/README.md)
- [Scale workflow](../../../docs/measurement-calibration/scale/README.md)
- [Calibration workflow](../../../docs/measurement-calibration/calibration/README.md)
- [Documentation index](../../../docs/INDEX.md)
- [Contributor guide](AGENTS.md)
- [Sources and runtime verification](../../../SOURCES.md)

The app is intentionally organized as a desktop engineering workspace: header,
ribbon, sidebar controls, viewer viewport, and diagnostic footer. Preserve
that structure when extending its behavior.
