---
"clarusjs": patch
---

`(hashchange)`, `(popstate)`, `(pageshow)`, `(beforeunload)`, `(storage)` and window's other own events on `<body>` get a warning from the compiler and the `event-name` lint rule: they never fire there (the browser sends them to `window`, and only body's `on…` attributes forward to it), so add the listener to `window` in the script. `(unload)` no longer gets "did you mean (load)?" (#2219).
