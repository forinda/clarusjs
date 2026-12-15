---
'clarusjs': minor
---

Guards over client routes (#1545): a `+guard.ts` over a `'client'` route is no longer an error. Its shell and page module stay public files; its `__data.json` is no longer written by the build but answered per request, after the guards, by a `load()` that gets the request and cookies, with `Cache-Control: private, no-store`. The route's data is listed with the server routes, so the Netlify, Vercel and Cloudflare adapters, `clarusjs serve` and `vite preview` send it to the handler, and the manifest marks it. On a first load, a data request the guard redirects sends the visitor where the redirect leads. A guard over a static route still fails the build, and its message now names the guard and says to make the route `'server'` or `'client'` or move the guard. The guarded route's shell counts as a client route for the manifest, the link check and the sitemap (it isn't listed).
