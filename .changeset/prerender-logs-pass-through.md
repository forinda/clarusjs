---
'clarusjs': patch
---

`vite build` no longer fails when a component or loader logs to the console while a page is prerendered (#1525). The prerender process now sends its result on its own pipe, and the logs reach the build's output: stdout as it comes, stderr once the prerender ends.
