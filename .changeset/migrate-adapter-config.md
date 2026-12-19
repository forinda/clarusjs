---
'clarusjs': minor
---

`clarusjs migrate` also rewrites the project's `vite.config` (#1689): the deprecated `adapter: 'netlify' | 'vercel' | 'cloudflare'` option of `clarusjs()` becomes the plugin from `@clarusjs/deploy`, imported and added after `clarusjs()` in `plugins`. A config it can't rewrite safely (the option computed, `clarusjs()` not in a `plugins: [...]` list, the name already taken) is left as it is, with a note. The build's deprecation warning says so.
