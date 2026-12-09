---
'clarusjs': patch
---

`clarusjs check`: a `.clarusjs/check.lock` that hasn't been refreshed for ten minutes is taken over, whatever process it names, instead of being waited on indefinitely. The lock now holds a token with its pid, and a run removes only its own lock.
