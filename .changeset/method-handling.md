---
"clarusjs": patch
---

Method handling (#1923): `OPTIONS` on an endpoint without its own handler answers 204 with its `Allow` (it answered 405); a server page whose `.load.ts` exports `POST` lists it in `Allow` for a 405 and `OPTIONS`; and a path no page or endpoint has is a 404 whatever the method, not a 405 or 204. An endpoint's `Allow` now includes `OPTIONS`.
