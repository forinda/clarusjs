---
"clarusjs": patch
---

A same-origin write from a page sent with `Referrer-Policy: no-referrer` (helmet's default) is no longer refused: an `Origin` of `null` is accepted when the browser marks the request `Sec-Fetch-Site: same-origin`, and refused otherwise, as before (#1892).
