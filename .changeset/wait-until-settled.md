---
"clarusjs": minor
---

`waitUntilSettled()` from `clarusjs/testing`: resolves once the work handed to `waitUntil()` has ended and rejects with what failed, so a test can assert background work (`callEndpoint()` answers before it ends, as the server does). Before, a failure was only logged and the test passed (#2203).
