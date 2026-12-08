---
"clarusjs": patch
---

Compiling is about twice as fast: a component's script and template expressions are parsed once per compile instead of up to ten times. `vite build` also writes `clarusjs-manifest.json` quickly for large sites: matching each route to its layouts and guards no longer grows with the cube of the page count (1,000 pages took over a minute; now well under a second).
