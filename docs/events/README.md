# Events

## Status: Research guide

Viewer events are lifecycle and state signals, not interchangeable success
responses. Use the documented event that corresponds to the operation being
performed. For example, `fileReady` provides the transient file index used by
measurement workflows; progress and metadata messages do not replace it.

When adding an event contract, document its payload source, correlation or
file filtering requirements, late-event behavior, and the runnable example
that exercises it. See [SOURCES.md](../../SOURCES.md) for the existing
document and measurement evidence.
