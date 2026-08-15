# Persistence

## Status: Research guide

Canvas snapshots are authoritative for viewer state. Local storage may support
UI continuity, but it must not be used as proof that a scale, calibration, or
other Canvas operation succeeded.

The verified scale workflow requires a matching selected `scalesSnapshot`
after add or selection. Any persisted measurement-related data must preserve
`preciseValue` and be revalidated before it is sent to Canvas. See the
[scale workflow](../measurement-calibration/scale/README.md) and
[SOURCES.md](../../SOURCES.md).
