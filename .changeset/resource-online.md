---
'clarusjs': minor
---

`resource()` can refetch when the connection comes back: `refetch: { online: true }` runs it again on the `online` event, hidden pages too, so a resource that failed offline recovers by itself instead of waiting for focus, an interval or `refetch()` (#923).
