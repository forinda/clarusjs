---
"clarusjs": patch
"@clarusjs/ui-primitives": patch
---

Types in public signatures can be imported: `Fetcher` from `clarusjs/fetch` (`resource()`'s fetcher), `Renderable` from `clarusjs/testing` (`render()`'s component), `Unsubscribe` from `clarusjs/interop` (`from()`'s subscription), and `ForTransition` from `clarusjs/runtime`; and `RovingFocusOptions`, `TypeaheadOptions`, `DismissOptions`, `PositionOptions` and `ToastOptions` from `@clarusjs/ui-primitives`' root, not only from their subpaths (#2252).
