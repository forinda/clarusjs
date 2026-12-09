---
'clarusjs': minor
---

The plugin's `routes` option is typed by rendering mode: each value is `'static' | 'server' | 'client'`, so editors offer the three and a typo is a type error instead of a build error. A config that passes a value typed as a plain `string` (read from somewhere else) needs it narrowed, for example `mode as 'server'`; a config written in JavaScript is unaffected, and an unknown mode is still reported when the build starts.
