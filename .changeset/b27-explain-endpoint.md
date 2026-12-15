---
'clarusjs': patch
---

`clarusjs explain <path>` on an endpoint now describes it as one (#854): the file whose handler answers, that it answers every request, and its guards, instead of a server page's render, loader and "Islands decided per request". Its `--json` output names the endpoint file.
