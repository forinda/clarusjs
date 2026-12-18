---
'@clarusjs/deploy': minor
---

New package: the Netlify, Vercel and Cloudflare adapters, moved out of `clarusjs`, one subpath each: `@clarusjs/deploy/netlify`, `@clarusjs/deploy/vercel`, `@clarusjs/deploy/cloudflare`. Each is a Vite plugin (`plugins: [clarusjs(), netlify()]`) and writes what it did before as `adapter: 'netlify'`. Build-time only, with no dependencies.
