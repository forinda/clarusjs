---
'clarusjs': patch
---

A page asked with another method than `GET` or `HEAD` answers 405 with `Allow: GET, HEAD` (RFC 9110 requires the header), and `OPTIONS` answers 204 with the same header.
