---
'clarusjs': patch
---

`clarusjs/fetch`: a keyed resource's `initial` (what the server HTML shows now) replaces an older cached answer for
that key instead of losing to it, so returning to a page no longer flips it back to stale data. `action()` joins a call
only when its input is equal (compared as JSON, like keys); a call with another input runs alongside it instead of
being dropped with the first call's answer.
