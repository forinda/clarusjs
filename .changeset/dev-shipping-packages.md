---
'clarusjs': patch
---

`vite dev` starts without reading and converting every page first: the packages that ship components (bundled for server rendering, their imports pre-bundled) are found from the app's dependencies and theirs. A build still reads every page. The docs site's dev server is ready in about 0.6 s instead of 4 to 5 s; the first page's request now does that page work, so the time to a first rendered page is about the same (#889).
