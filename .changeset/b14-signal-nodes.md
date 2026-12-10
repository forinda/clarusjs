---
'clarusjs': patch
---

A `state()` nothing reads takes less memory (#1301 P4): its set of readers is made when it's first read, 416 → 264 B per signal in Node. A list's row signals that no part of the row reads (an unused `$index`) no longer cost a `Set` each. The browser runtime grows by 14 B gzip.
