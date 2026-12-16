---
'clarusjs': patch
---

A route param that isn't a valid segment now names the route (`route '/users/[id]': ...`), not `href()`, since `api()` reports it too (#1598).
