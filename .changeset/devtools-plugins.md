---
'clarusjs': minor
'@clarusjs/devtools': minor
---

Devtools has a Plugins tab: each clarusjs plugin's adapter, build steps, extended options, the keys it provides (server `app`, `useLocals()`, browser `app`) and its env contract's variables, each set, missing or invalid. Keys and states only, never values. It reads the clarusjs plugin's new `api.devtools.plugins()` (experimental).
