---
'clarusjs': patch
---

A child island that an island re-renders in the browser no longer runs its browser code again on every update (#833). The parent renders it with the child's server render function, where `browser` from `clarusjs/runtime` was `true`, so code under `if (browser) { … }` (a listener on `window`, a timer, a fetch) ran once more per parent update and was never disposed. That render function now reads `browser` as `false`, as on the server; the island's own module still reads `true`. A module of the app the component imports still reads the real value.
