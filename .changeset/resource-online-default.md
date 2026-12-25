---
'clarusjs': minor
---

**Behaviour change:** `resource()` now refetches by default when the connection comes back (#923·7), so a resource that failed offline recovers without a reload, even in a background tab. Before, this needed `refetch: { online: true }`. Turn it off with `refetch: { online: false }`. A resource with `onStart: false` keeps it off unless you set it, so the connection coming back never starts one that's waiting for its first run.
