---
'clarusjs': patch
---

Attaching an island, and wiring a branch, row or region, finds the elements its events, bound attributes and `[use]` behaviours are on in the same walk that finds its markers, instead of a query per binding. Attaching 2,000 rows with two events and two bound attributes each is about 18% faster in Chromium (40 → 33 ms), and the browser runtime is 35 B smaller (#1301).
