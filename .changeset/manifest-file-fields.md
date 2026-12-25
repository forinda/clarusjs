---
'clarusjs': patch
---

The endpoint manifest lists a `defineHandler()`'s `files` fields, and the OpenAPI document describes such an endpoint's body as `multipart/form-data` only, with each file field as a binary string beside the body schema's fields (it offered JSON, which can't carry a file).
