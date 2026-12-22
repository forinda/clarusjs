---
'clarusjs': patch
---

The server encodes an island's props and state, and a client route's data, in one walk instead of two (about 20% less time for a 1,000-row prop), still refusing `h()` output by its path. Data nested deep enough to overflow the stack is now a `RangeError` naming where it is, not a bare "Maximum call stack size exceeded".
