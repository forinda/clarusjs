---
'clarusjs': minor
---

`vite build` warns when the site has no 404 page. Without `404.tscl` the build writes no `404.html`, so hosts answer unknown addresses with their own page, such as Netlify's "Page not found".
