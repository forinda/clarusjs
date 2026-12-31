---
'clarusjs': patch
---

A new lint rule, `browser-global` (CL0099), a warning by default: `clarusjs check` reports a component's script reading `window`, `document`, `localStorage`, `EventSource`, `matchMedia` or another browser-only global in code the server render runs (the script's top level, an `effect()` or `derived()` callback) outside an `if (browser)` guard. Until now that was found only when the page answered 500 (#2133).
