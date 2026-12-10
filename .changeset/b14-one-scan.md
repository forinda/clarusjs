---
'clarusjs': patch
---

Attaching an island finds its markers in one walk per context (#1301 P5): each hole list, `@if`, `@for` and re-rendered child used to walk the whole island again. An island with 1,000 rows now steps over each node about 13 times while it attaches, down from 37. The browser runtime grows by 25 B gzip.
