---
'clarusjs': patch
---

A server render allocates less, so a busy server spends less time collecting garbage (#2150). On a benchmark site, a request allocates 24–36% less, and the server answers 12–21% more requests per second under 50 connections.

- The comment mask no longer copies a page whose comments can't read as tags. clarusjs's own markers can't.
- A `@for` array is copied in one step.
- `classValue()` builds one list.
- A route's folder chain, its guard files and each head tag's key are worked out once, not on every request.

The deployment guide now says how much memory a Node server takes under load, and which flags cap it.
