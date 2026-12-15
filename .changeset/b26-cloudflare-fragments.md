---
'clarusjs': patch
---

Fragment navigation works on Cloudflare: Pages, and Workers' static assets by default, answer `/x/index.frag.html` with a 307 to `/x/index.frag`, which a fragment request doesn't follow, so every fragment navigation became a full page load. With `fragments` on, the `cloudflare` adapter now puts two 200 rewrite rules first in `_redirects` that serve each `index.frag.html` as it is (also under a base).
