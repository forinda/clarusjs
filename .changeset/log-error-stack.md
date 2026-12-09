---
'clarusjs': patch
---

A server error is logged with the error itself after its line, so its stack and `cause` reach the log (and a failing prerender's output); before, only its message did. An endpoint's failure is logged once, not twice.
