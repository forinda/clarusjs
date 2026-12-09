---
'clarusjs': patch
---

`clarusjs check`: a `.clarusjs/check.lock` that hasn't been refreshed for ten minutes is taken over, whatever process it names, instead of being waited on indefinitely. The lock now holds a token with its pid, and a run removes only its own lock.

TypeScript is stopped after nine minutes, with an error that says so, so it never runs on after its lock could be taken over; a lock that can't be read (a folder at its path) is an error instead of an endless wait.
