---
'clarusjs': minor
---

New `clarusjs/persist` (experimental, #836): `persist(store, key, { storage, version, maxAge })` keeps a store across page loads in `localStorage` (default, kept in step across tabs), `sessionStorage` or a cookie. The value is restored when the module loads and written on each change; a value stored by another version, or not written by `persist()`, is dropped; storage the browser blocks leaves the store working. With `storage: 'cookie'` the server renders each request's cookie value (templates, server code and `shared(store)`), so a theme or a sidebar shows as it was left with no flash. Its own module: a page without it ships none of it.
