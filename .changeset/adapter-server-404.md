---
'@clarusjs/deploy': minor
---

A server-rendered 404 page (`'/404': 'server'`, or every route `'server'`) now answers unknown paths on Netlify, Vercel and Cloudflare. There is no `404.html` then, so the host used to send its own error page.
- Vercel and Netlify send what no file answers to the function. Netlify excludes the paths of the site's `_redirects` rules (`excludedPath`), so they still answer first. Under a base, unknown paths on Netlify still get Netlify's page.
- On Cloudflare Pages, `_routes.json` sends every path but `/assets/*` to the worker, which serves the static files itself and renders the 404 page for the rest. Page views then count as worker requests.
