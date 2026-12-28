---
'clarusjs': patch
---

A client that closes the connection while a page or endpoint is still being made (a slow `load()`) is no longer logged as "the response body failed after it started" (`ERR_STREAM_UNABLE_TO_PIPE`): the body is cancelled and nothing is reported, as for a client that leaves mid-stream.
