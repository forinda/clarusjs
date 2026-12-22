---
'clarusjs': patch
---

`clarusjs/fetch`: when the last resource leaves a key and its request is aborted, a fetcher's abort listener that asks for the same key again now starts a new request instead of getting the aborted one's error.
