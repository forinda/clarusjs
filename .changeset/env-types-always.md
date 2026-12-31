---
'clarusjs': patch
---

`.clarusjs/env.d.ts` is written on every `vite dev`, `vite build` and `clarusjs check` run, declaring no variables while neither the app nor a plugin sets the `env` option, so a tsconfig can include it from the start (#2125). It's written before the missing-variables check, so a build that fails on one leaves types that match the config. The Getting started tsconfig includes it.
