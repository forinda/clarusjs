---
'clarusjs': patch
---

Fragment navigation works on Cloudflare: Pages, and Workers' static assets by default, answer `/x/index.frag.html` with a 307 to `/x/index.frag`, which a fragment request doesn't follow, so every fragment navigation became a full page load. With `fragments` on, the `cloudflare` adapter now adds two 200 rewrite rules to `_redirects` that serve each `index.frag.html` as it is (also under a base). They go after the site's exact redirects (which keep Cloudflare's static-rule budget) and before its other rules. A project whose wrangler config sets `html_handling` to `none` gets no rules: its fragments are served as they are.
