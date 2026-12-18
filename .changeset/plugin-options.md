---
'clarusjs': minor
---

New, experimental: `ctx.extend()` in a plugin's setup adds to clarusjs's options, merged under the app's: `components` (`dirs`, `libraries`), `sources`, `lintRules`, `layouts`, `redirects`, `headers`, `csp` directives, `head` tags, `env` and `routes`. The app's own values win; two plugins that add the same library, page source or lint rule, or set a route, redirect or header differently, fail the build naming both. A plugin's CSP directives apply only when the app turns CSP on. `ctx.hook('config', fn)` reads the merged options, frozen, once every plugin has set up (dev and build).
