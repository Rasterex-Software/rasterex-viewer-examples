# Rasterex Implementation Guide

This is the repository's implementation reference. Start here to find a
validated workflow, its runnable example, and the evidence behind it. Source
IDs refer to the repository-wide [SOURCES.md](../SOURCES.md) register.

| Topic | Verification status | Runnable starting point |
| --- | --- | --- |
| [Measurement workflow](measurement-calibration/measurement/README.md) | Verified (`DOC-001`, `MEAS-001`, `EXAMPLE-003`, `EXAMPLE-REACT-003`) | [Vanilla TypeScript 03](../examples/vanilla-typescript/03-measurement-calibration/) · [React 03](../examples/react-vite/03-measurement-calibration/) |
| [Manual scale](measurement-calibration/scale/README.md) | Verified (`MEAS-001`, `CANVAS-001`, `EXAMPLE-003`, `EXAMPLE-REACT-003`) | [Vanilla TypeScript 03](../examples/vanilla-typescript/03-measurement-calibration/) · [React 03](../examples/react-vite/03-measurement-calibration/) |
| [Calibration](measurement-calibration/calibration/README.md) | Verified (`DOC-001`, `MEAS-001`, `EXAMPLE-003`, `EXAMPLE-REACT-003`) | [Vanilla TypeScript 03](../examples/vanilla-typescript/03-measurement-calibration/) · [React 03](../examples/react-vite/03-measurement-calibration/) |
| [Compare and align](compare-and-align/README.md) | Verified (`COMPARE-001`, `EXAMPLE-005`, `REVIEW-005`) | [Vanilla TypeScript 05](../examples/vanilla-typescript/05-compare-and-align/) |
| [Takeoff](takeoff/README.md) | Research guide | [Vanilla TypeScript 03](../examples/vanilla-typescript/03-measurement-calibration/) for the verified scale prerequisite |
| [Annotations](annotations/README.md) | Research guide | [Vanilla TypeScript 06](../examples/vanilla-typescript/06-annotations-management/) |
| [Print Portion and Modern Annotations](annotations/print-portion-and-modern.md) | Published SDK contract (`SDK-PRINT-MODERN`) | [All four frameworks](../README.md#print-portion-and-modern-annotations) |
| [Events](events/README.md) | Research guide | The example owning the event domain |
| [Persistence](persistence/README.md) | Research guide | [Vanilla TypeScript 03](../examples/vanilla-typescript/03-measurement-calibration/) for confirmed-scale state |
| [Snapping](snapping/README.md) | Research guide | No verified example yet |
| [Extraction](extraction/README.md) | Research guide | No verified example yet |
| [Troubleshooting](measurement-calibration/troubleshooting/README.md) | Verified diagnostics for measurement scope | [Vanilla TypeScript 03](../examples/vanilla-typescript/03-measurement-calibration/) |

## Supporting material

| Document | Role |
| --- | --- |
| [Scale and calibration reference](measurement-calibration/SCALE_AND_CALIBRATION_REFERENCE.md) | Background material. Its linked companion documents are not present in this repository, so it is not a workflow authority. |
| `measurement-calibration/measurement.md` | Unclassified code reference; it is not indexed as implementation guidance or evidence. |

## How to use this guide

1. Find the topic above and follow its links to a runnable example.
2. Check the stated verification status before relying on a behavior.
3. Trace every implementation claim to the source IDs listed in
   [SOURCES.md](../SOURCES.md), SDK declarations, or a documented runtime
   observation.
4. Add new findings to the relevant topic page and source record together.

“Research guide” means the topic is deliberately discoverable but has not yet
been verified as a supported SDK workflow in this repository. It must not be
implemented from inference alone.
