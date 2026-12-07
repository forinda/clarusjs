---
'clarusjs': patch
---

`clarusjs serve`, `serve()` and `createListener()` take the site's public address for request URLs: `--origin` / `origin`, else `$ORIGIN`, else the build's `site.url`, and only then the Host header. On the Node bridge (dev, preview, serve) a Host header that isn't a host and port is no longer used, and an absolute request target keeps only its path.
