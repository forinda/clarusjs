---
"clarusjs": patch
---

`adapter: 'cloudflare'`: each page is also written as `<path>.html` next to `<path>/index.html`, so Cloudflare serves a page at its canonical URL (`/path`, or `/base/path` under a base) with a 200 instead of a 307 to `/path/`. The deploy's HTML doubles on disk; Cloudflare uploads assets by content hash, so the copies cost no upload.
