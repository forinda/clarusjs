---
'clarusjs': patch
---

The layout `<html>` check reads each layout's cached parse with its component names instead of replacing it with a names-less one, so the next page graph or slot read doesn't parse the layout again.
