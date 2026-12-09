---
'clarusjs': patch
---

`clarusjs check`: a `.clarusjs/check.lock` that hasn't been refreshed for ten minutes is taken over, whatever process it names, instead of being waited on indefinitely. The lock now holds a token with its pid, and a run removes only its own lock.

The lock is refreshed as each file is read and compiled, and TypeScript is stopped after nine minutes with an error that says so, so a running check's lock is never taken over; a lock that can't be read (a folder at its path) is an error instead of an endless wait.
