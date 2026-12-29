---
"clarusjs": patch
---

`cookies.set()` or `cookies.delete()` after the response was sent (while its body streams, in an `eventStream()` source) throws, instead of the cookie being dropped without a word (#1925).
