---
'clarusjs': patch
---

On Cloudflare under a base, links without a trailing slash stay under the base (#917). The worker passed on the static assets' redirects, which drop the base (`/docs/guide/install` went to `/guide/install/`). It now adds the base back, and serves the site's `404.html` for a missing file instead of an empty 404.
