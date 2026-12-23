---
'@clarusjs/deploy': minor
---

`@clarusjs/deploy/cpanel` (#1739): shared hosting run by cPanel, on Apache or LiteSpeed. `cpanel()` writes `dist/client/.htaccess` with the site's headers (the defaults too), its static redirects as 301s, pretty URLs (`/about` serves `about/index.html`, `/about/` redirects to `/about`), the 404 page and the base; and, for a site with server routes, `dist/app.cjs`, the startup file of cPanel's Node.js app (Passenger), which serves the whole site as `clarusjs serve` does.
