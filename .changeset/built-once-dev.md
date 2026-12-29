---
"clarusjs": patch
---

A static or client page's `load()` sees in dev what the build has: `request.url` has no query and `request.clone()` is guarded as `request` is, so dev can't show content a build couldn't. Prerendering asks for each page at the site's address (`site.url`), so absolute URLs a `load()` builds from `url.origin` are the site's, not `localhost` (#1940).
