---
'clarusjs': minor
---

New `clarusjs/fetch/cache` subpath (experimental, #838): `query(name, fetcher, options)` defines a query once (its key name, a fetcher of one params value, and shared options) with `resource()`, `prefetch()`, `setData()` and `invalidate()` taking its params, typed by the answer; `setIn(key, path, value)` changes one place in a cached answer, copying only the objects along the path. Its own module, so a page that doesn't use it pays nothing.
