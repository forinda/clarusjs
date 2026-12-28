---
'clarusjs': patch
---

A click to a client route after a new deploy loads that page normally instead of rendering the new build's data with the open page's code. `<path>/__data.json` now carries the build's id, `[build, props]`, and the router compares it with its shell's, as fragment navigation already does. The first render still takes the data as it is.
