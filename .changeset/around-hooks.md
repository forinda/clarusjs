---
'clarusjs': minor
---

A folder's `+around.ts` runs around every route under it, once its guards allowed the request (#2127). `around(context, next)` gets the answer `next()` gives and returns the one sent, so it can add headers (`Cache-Control: private, no-store` on personal pages), count, or answer instead without calling `next()` (an allowance spent). Outer folders first; pages (`GET` and `POST`), client route data and endpoints all go through it. New types `Around` and `AroundContext` from `clarusjs/server`, and an `around` step in `handleTrace()`. One over a static route, or one that exports no `around`, fails the build naming it.
