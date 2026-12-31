---
'clarusjs': patch
---

A write refused as cross-site is no longer credited to its endpoint in the dev trace (#2121): `x-clarusjs-answered-by` says `csrf`, `Server-Timing` has no `endpoint` entry for the handler that never ran, `handleTrace()` hears a `csrf` step (a new value of `step`), and `vite dev` logs each refusal with its method, path, file and why.
