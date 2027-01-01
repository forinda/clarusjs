---
'clarusjs': minor
---

A server page's `load()` can now set its answer's `Cache-Control` with `cache()` (#2154), for a page that's the same for everybody: `cache('public, max-age=60')` lets a CDN keep it. Before this, every server route's page was `private, no-store`, even `/terms` under a layout that reads the session.

It's safe by default:
- A request with a `Cookie` or an `Authorization` header stays `private, no-store`, unless the value is private itself.
- A public answer gets `Vary: Cookie, Authorization`.
- An answer that sets a cookie is made private, as before.

The page's fragment carries the same value, as does a guarded client route's data. On a static or client route `cache()` is an error, and a layout's or a component's loader can't call it.

`LoadContext` gains `cache(value)`. `GuardContext` and an endpoint's context leave it out, as they leave out `status`. A context built by hand, in a test for example, needs a `cache` too.
