---
'@clarusjs/deploy': minor
---

`netlify({ forceRedirects: true })` writes the `redirects` option's `_redirects` lines as `301!`, so Netlify answers each old path with the 301 instead of the forwarding page the build writes there. Lines from the site's own `public/_redirects` stay as written. Experimental, like the rest of the adapter API.
