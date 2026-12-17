---
'clarusjs': patch
---

`eventStream()` opens with a comment line (#872), so the response's headers reach the client at once; servers held them until the first event or keep-alive comment.
