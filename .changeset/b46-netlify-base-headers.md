---
'@clarusjs/deploy': patch
---

`netlify()` under Vite's `base`: the files the rewrite also leaves reachable without the base get the site's `_headers` too. Each rule written with the base gets a copy without it (a `/docs/*` rule becomes `/*`, so no path gets a header twice).
