---
'clarusjs': patch
---

`clarusjs check`: two runs on one project no longer share `.clarusjs/virtual` and the TypeScript build info at the same time. A run holds `.clarusjs/check.lock`; a second run waits for it (saying so after a second), and a lock left by a process that has ended is taken over. The build info is written through a temporary file renamed over it, so a run killed mid-write keeps the last good one (#1052).
