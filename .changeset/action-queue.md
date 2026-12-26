---
'clarusjs': minor
---

`action()` takes `concurrency: 'queue'` (#838): each call runs once the calls before it have settled, in call order, equal inputs too, for saves that must reach the server in order. A failure doesn't stop the queue; `abort()` cancels the running call and the queued ones, which never start.
