---
"clarusjs": patch
---

`adapter: 'netlify'`: each page is also written as `<path>.html` next to `<path>/index.html`, so Netlify serves a page at its canonical URL (`/path`, as in `<link rel="canonical">`, `og:url`, the sitemap and links) with a 200 instead of a 301 to `/path/`, and redirects `/path/` to `/path`. The deploy's HTML doubles on disk; Netlify uploads files by content hash, so the copies cost no upload. A page named `index` (`/account/index`) is not copied to `account/index.html` when a server route answers `/account`: Netlify would serve the copy there before the function. Cloudflare gets the same copies.
