---
'clarusjs': minor
---

**Breaking:** the plugin's `adapter` option, deprecated since 0.34, is removed ahead of 1.0. Setting it is now an error that names the plugin to add, such as `import netlify from '@clarusjs/deploy/netlify'` and `plugins: [clarusjs(), netlify()]`. `clarusjs migrate --write` rewrites `vite.config` for you, as it has since 0.36.
