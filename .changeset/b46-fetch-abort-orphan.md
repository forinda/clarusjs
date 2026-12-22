---
'clarusjs': patch
---

`clarusjs/fetch`: a keyed request is now aborted (its `signal`, and its retries stop) once no resource waits for it any more: the last island showing its key went away or moved to another key. It goes on while another resource or a `prefetch()` waits for it.
