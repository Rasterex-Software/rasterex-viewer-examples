# Rasterex Web Viewer SDK Examples

Runnable examples for integrating [`@rasterex/viewer`](https://www.npmjs.com/package/@rasterex/viewer) with web applications. Each example is self-contained: install its dependencies and run it from that example's directory.

## Example collections

- [Vanilla TypeScript](./examples/vanilla-typescript/) — document loading, annotations, measurements, CAD layers and blocks, compare and align, and styling.
- [React + Vite](./examples/react-vite/) — the same core workflows plus a creative compare-overlay example.
- [Angular](./examples/angular/) — document loading, annotations and styling, and measurement calibration.
- [Next.js](./examples/next/) — App Router examples for document loading, annotations and styling, and browser-local file opening.

The root Vite app is an examples portal. It launches the Vanilla TypeScript collection; use the directories above to open the React, Angular, and Next.js implementations.

## Print Portion and Modern Annotations

Try both workflows in any of the four framework collections. Each project
opens the workshop floor plan and lets you create a Count group, compare
appearances, and print a selected area.

- [Vanilla TypeScript](examples/vanilla-typescript/10-print-portion-and-modern-annotations/)
- [React + Vite](examples/react-vite/10-print-portion-and-modern-annotations/)
- [Angular](examples/angular/10-print-portion-and-modern-annotations/)
- [Next.js](examples/next/10-print-portion-and-modern-annotations/)

[Workflow and verification notes](docs/annotations/print-portion-and-modern.md)

## Run an example

```bash
cd examples/react-vite/01-basic-document-loading
npm install
npm run dev
```

Replace the path with any example directory. The root portal can be run in the same way:

```bash
npm install
npm run dev
```

## Viewer lifecycle

Before calling viewer APIs, ensure the container has non-zero dimensions, then mount and await the ready handshake. Destroy the viewer when the host component or page is removed.

```ts
import { createViewer } from "@rasterex/viewer";

const viewer = createViewer({ container: "#rx-viewer" });
await viewer.mount();
await viewer.ready();

await viewer.documents.open({ url });

// On teardown
viewer.destroy();
```

See the README in each example directory for its specific workflow and [Rasterex documentation](https://documentation.rasterex.com) for the SDK reference.

## Repository documentation

The [Rasterex Implementation Guide](docs/INDEX.md) is the starting point for
measurement, scale, calibration, compare and align, takeoff, annotations,
events, persistence, snapping, and extraction knowledge. It links each topic to its runnable
example and labels whether its behavior has been verified.

### Find the right starting point

| Need | Read | Run or inspect |
| --- | --- | --- |
| Build a measurement POC | [Measurement workflow](docs/measurement-calibration/measurement/README.md) | [Vanilla TypeScript measurement & calibration](examples/vanilla-typescript/03-measurement-calibration/) |
| Add or change a document scale | [Scale workflow](docs/measurement-calibration/scale/README.md) | [Vanilla TypeScript measurement & calibration](examples/vanilla-typescript/03-measurement-calibration/) |
| Calibrate from a known dimension | [Calibration workflow](docs/measurement-calibration/calibration/README.md) | [Vanilla TypeScript measurement & calibration](examples/vanilla-typescript/03-measurement-calibration/) |
| Compare or align two drawings | [Compare and align workflow](docs/compare-and-align/README.md) | [Vanilla TypeScript compare & align](examples/vanilla-typescript/05-compare-and-align/) |
| Research takeoff, annotations, events, persistence, snapping, or extraction | [Implementation Guide](docs/INDEX.md) | The example linked from the topic page |

For implementation work, read [AGENTS.md](AGENTS.md) and
[SOURCES.md](SOURCES.md) before treating a repository document as an API
contract.
