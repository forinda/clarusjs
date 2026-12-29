---
'clarusjs': patch
---

`mutate()` during a request: the newest write wins for every resource (#1921). An unkeyed resource used to let the answer to the request in flight replace the value `mutate()` set, while a keyed one dropped it. Now both drop it; the next request's answer is shown as before.
