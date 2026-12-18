---
'clarusjs': minor
---

**Breaking** (one install line): the Netlify, Vercel and Cloudflare adapters moved out of `clarusjs` into the new `@clarusjs/deploy` package, and each is now added as a plugin: `import netlify from '@clarusjs/deploy/netlify'`, then `plugins: [clarusjs(), netlify()]`. The `adapter: 'netlify'` option still works while `@clarusjs/deploy` is installed, with a warning showing the line to write instead; it is deprecated and goes in 1.0. Without the package, the build stops with the install line.

New, experimental: `clarusjs/plugin`, the plugin API the adapters are built on. A clarusjs plugin is an ordinary Vite plugin with a `clarusjs: { setup(ctx) }` key, run in the order of `plugins`. `vite build` runs as a fixed pipeline, and plugins join it with `ctx.hook('pages' | 'package', fn)`: `pages` hooks add site files before the CSP is hashed and the secret check and precompression run; `package` hooks write host output after. Then `dist/client` is sealed: a later change fails the build, except files an adapter declares (`hostFiles`), which are secret-checked again. `ctx.adapter()` registers the deployment adapter (one per build). `definePlugin()` types a plugin, and `parseRoute()` splits a route into its segments. Experimental APIs can change in any minor version.
