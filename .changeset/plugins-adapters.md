---
'clarusjs': minor
---

**Breaking** (one install line): the Netlify, Vercel and Cloudflare adapters moved out of `clarusjs` into the new `@clarusjs/deploy` package, and each is now added as a plugin: `import netlify from '@clarusjs/deploy/netlify'`, then `plugins: [clarusjs(), netlify()]`. The `adapter: 'netlify'` option still works while `@clarusjs/deploy` is installed, with a warning showing the line to write instead; it is deprecated and goes in 1.0. Without the package, the build stops with the install line.

New, experimental: `clarusjs/plugin`, the plugin API the adapters are built on. A clarusjs plugin is an ordinary Vite plugin with a `clarusjs: { setup(ctx) }` key, run in the order of `plugins`; `ctx.adapter()` registers a deployment adapter, whose `pages(build)` runs before the build's secret check and precompression and `write(build)` after. `definePlugin()` types a plugin, and `parseRoute()` splits a route into its segments. Experimental APIs can change in any minor version.
